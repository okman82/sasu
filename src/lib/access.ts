// 사수는 "내 Codyssey API 키"로만 쓴다 (0.4.0부터 이용 코드 없음).
// 개인 키는 이 브라우저에만 암호화해 두고(keyring.ts), 요청마다 x-codyssey-key 헤더로 보낸다.
// 중계 서버는 키를 Codyssey 로 넘기기만 하고 저장 · 기록하지 않는다. (Codyssey 가 브라우저 직접 호출(CORS)을 막아 중계가 필요하다)
import { currentKey, forgetKey, loadKey, saveKey } from './keyring'

// 예전(0.3.0 이하) 이용 코드 흔적 지우기
function clearLegacyCode() {
  try {
    window.localStorage.removeItem('sasu-access-code')
    window.sessionStorage.removeItem('sasu-access-code')
  } catch {
    /* 무시 */
  }
}

export const isUnlocked = () => !!currentKey()

// 앱이 켜질 때 한 번 (저장된 개인 키를 풀어 둔다)
export async function initAuth() {
  clearLegacyCode()
  await loadKey()
}

export const LOCK_EVENT = 'sasu-locked'

// 잠그기: forget=true 면 이 기기에 저장된 키도 지운다
export async function lock(forget = false) {
  if (forget) await forgetKey()
  window.dispatchEvent(new Event(LOCK_EVENT))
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
export async function apiPost(path: '/api/chat' | '/api/models', body: unknown): Promise<Response> {
  const res = await fetch(path, {
    method: 'POST',
    headers: { 'content-type': 'application/json', 'x-codyssey-key': currentKey() ?? '' },
    body: JSON.stringify(body),
  })
  // 키 자체가 거절됐을 때만 이 기기의 키를 지운다 (한도 소진 · 일시 오류로는 지우지 않는다)
  if (res.status === 401) {
    const err = (await res.clone().json().catch(() => null))?.error
    if (err === 'bad_key' || err === 'no_key') await lock(true)
  }
  return res
}
