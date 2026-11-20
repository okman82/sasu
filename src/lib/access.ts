// 사수는 "내 Codyssey API 키"로만 쓴다 (0.4.0부터 이용 코드 없음).
// 개인 키는 이 브라우저에만 암호화해 두고(keyring.ts), 요청마다 x-codyssey-key 헤더로 보낸다.
// 중계 서버는 키를 Codyssey 로 넘기기만 하고 저장 · 기록하지 않는다. (Codyssey 가 브라우저 직접 호출(CORS)을 막아 중계가 필요하다)
// v2: 디스코드로 로그인하고 서버에 키를 저장했으면(account.ts) 헤더 없이 보내고, 서버가 세션으로 키를 꺼내 쓴다.
import { currentKey, forgetKey, loadKey, saveKey } from './keyring'
import { accountReady, currentMe, loadMe, markServerKeyGone, wasSignedIn } from './account'
import { AUTH_CHANGED, withTimeout } from './timeout'

// 예전(0.3.0 이하) 이용 코드 흔적 지우기
function clearLegacyCode() {
  try {
    window.localStorage.removeItem('sasu-access-code')
    window.sessionStorage.removeItem('sasu-access-code')
  } catch {
    /* 무시 */
  }
}

export const isUnlocked = () => !!currentKey() || accountReady()

// 앱이 켜질 때 한 번 (저장된 개인 키를 풀어 둔다)
export async function initAuth() {
  clearLegacyCode()
  // 화면을 오래 막지 않는다: 저장된 키(기기 안)는 3초, 로그인 확인은 2.5초까지만 기다린다 (그동안은 "사수를 여는 중…" 화면).
  // 이 브라우저가 로그인해 있었으면 8초까지 기다린다 — 서버가 DB 를 깨우는 동안 첫 화면이 잠깐 보였다가 대화 화면으로 넘어가는 깜빡임을 막는다.
  // 늦게 끝나면 AUTH_CHANGED 로 알려 첫 화면이 바로 따라간다 (예전에는 인터넷이 느리면 검은 화면이 오래 이어졌다).
  const key = loadKey().then((k) => (window.dispatchEvent(new Event(AUTH_CHANGED)), k))
  const me = loadMe().then((m) => (window.dispatchEvent(new Event(AUTH_CHANGED)), m))
  await Promise.all([withTimeout(key, 3000, null), withTimeout(me, wasSignedIn() ? 8000 : 2500, currentMe())])
}

export const LOCK_EVENT = 'sasu-locked'

// 잠그기: forget=true 면 이 기기에 저장된 키도 지운다
// reason: 'logout'(스스로 나감) · 'change'(다른 키로 바꾸기) · 'home'(로그인 · 키는 그대로 첫 화면만 보기) · 없음(Codyssey 가 키를 거절)
export type LockReason = 'logout' | 'change' | 'home' | undefined
export async function lock(forget = false, reason?: LockReason) {
  if (forget) await forgetKey()
  window.dispatchEvent(new CustomEvent(LOCK_EVENT, { detail: { reason } }))
}

export type VerifyResult = 'ok' | 'bad' | 'badShape' | 'rateLimited' | 'error'

export async function verifyKey(key: string, remember: boolean): Promise<VerifyResult> {
  try {
    const res = await fetch('/api/verify', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ key: key.trim() }),
    })
    if (res.ok) {
      await saveKey(key, remember)
      return 'ok'
    }
    const err = (await res.json().catch(() => null))?.error
    if (res.status === 401) return 'bad'
    if (err === 'bad_key_shape') return 'badShape'
    if (err === 'rate_limited') return 'rateLimited'
    return 'error'
  } catch {
    return 'error'
  }
}

// 중계 서버 호출: 개인 키를 붙인다. Codyssey 가 키를 거절하면(폐기 등) 이 기기의 키를 지우고 첫 화면으로.
export async function apiPost(path: '/api/chat' | '/api/models', body: unknown, signal?: AbortSignal): Promise<Response> {
  // 로그인 + 서버 키가 있으면 헤더를 비워 보낸다 (서버가 세션의 키를 쓴다). 아니면 이 기기의 키.
  const useAccount = accountReady()
  const headers: Record<string, string> = { 'content-type': 'application/json' }
  if (!useAccount) headers['x-codyssey-key'] = currentKey() ?? ''
  const res = await fetch(path, { method: 'POST', credentials: 'same-origin', headers, body: JSON.stringify(body), signal })
  // 키 자체가 거절됐을 때만 키를 지운다 (한도 소진 · 일시 오류로는 지우지 않는다)
  if (res.status === 401) {
    const data = await res.clone().json().catch(() => null)
    if (data?.stored) {
      markServerKeyGone() // 서버가 저장된 키를 지웠다 → 첫 화면에서 다시 등록
      window.dispatchEvent(new Event(LOCK_EVENT))
    } else if (data?.error === 'bad_key' || data?.error === 'no_key') await lock(true)
  }
  return res
}
