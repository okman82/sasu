import { PRIVACY_VERSION } from './privacy'

// v2 계정 (디스코드 로그인 · 서버에 저장한 API 키). 서버가 v2 를 켜 두지 않았으면 enabled:false 로 화면에서 숨는다.
// 로그인 세션은 httpOnly 쿠키라 자바스크립트로 읽을 수 없다 — 같은 주소 요청에 브라우저가 알아서 붙인다.
export interface Me {
  enabled: boolean
  user?: { id: string; name: string } | null // id: 사수 안의 무작위 번호 (디스코드 ID 아님)
  hasKey?: boolean
  keyHint?: string | null
  usage?: { bytes: number; records: number; quota: number }
}

let me: Me = { enabled: false }

export const currentMe = () => me
// 로그인했고 서버에 키가 있다 → 키 없이 바로 질문할 수 있다
export const accountReady = () => !!(me.enabled && me.user && me.hasKey)
// 개인정보 안내에 동의한 판을 함께 보낸다 (서버가 사람마다 기록, 없으면 로그인을 시작하지 않음)
export const loginUrl = () => `/api/auth/login?consent=${PRIVACY_VERSION}`

// 이 브라우저가 로그인해 있었다는 표시 (쿠키는 자바스크립트로 못 읽어서 따로 둔다).
// 있으면 앱을 열 때 로그인 확인을 조금 더 기다린다 — 서버가 DB 를 깨우는 동안 첫 화면이 잠깐 보였다가 넘어가는 깜빡임을 막는다.
const SIGNED_IN = 'sasu-signed-in'
export function wasSignedIn() {
  try {
    return localStorage.getItem(SIGNED_IN) === '1'
  } catch {
    return false
  }
}
function rememberSignedIn(on: boolean) {
  try {
    if (on) localStorage.setItem(SIGNED_IN, '1')
    else localStorage.removeItem(SIGNED_IN)
  } catch {
    /* 저장이 막혀도 동작은 같다 (조금 덜 기다릴 뿐) */
  }
}

export async function loadMe(): Promise<Me> {
  try {
    const res = await fetch('/api/me', { credentials: 'same-origin' })
    me = res.ok ? ((await res.json()) as Me) : { enabled: false }
    if (res.ok) rememberSignedIn(!!me.user)
  } catch {
    me = { enabled: false }
  }
  return me
}

const json = (body?: unknown): RequestInit => ({
  credentials: 'same-origin',
  headers: { 'content-type': 'application/json' },
  body: body === undefined ? '{}' : JSON.stringify(body),
})

export type SaveKeyResult = 'ok' | 'bad' | 'badShape' | 'rateLimited' | 'login' | 'error'

export async function saveServerKey(key: string): Promise<SaveKeyResult> {
  try {
    const res = await fetch('/api/key', { method: 'POST', ...json({ key: key.trim() }) })
    const data = (await res.json().catch(() => null)) as { keyHint?: string; error?: string } | null
    if (res.ok) {
      me = { ...me, hasKey: true, keyHint: data?.keyHint ?? null }
      return 'ok'
    }
    if (data?.error === 'login_required') return 'login'
    if (data?.error === 'bad_key') return 'bad'
    if (data?.error === 'bad_key_shape') return 'badShape'
    if (data?.error === 'rate_limited') return 'rateLimited'
    return 'error'
  } catch {
    return 'error'
  }
}

export async function deleteServerKey() {
  await fetch('/api/key', { method: 'DELETE', ...json() }).catch(() => null)
  me = { ...me, hasKey: false, keyHint: null }
}

// 서버가 저장된 키를 거절했다고 알려 왔을 때 (폐기 · 변경)
export function markServerKeyGone() {
  me = { ...me, hasKey: false, keyHint: null }
}

export async function logout() {
  await fetch('/api/auth/logout', { method: 'POST', ...json() }).catch(() => null)
  me = { ...me, user: null, hasKey: false, keyHint: null }
  rememberSignedIn(false)
}

export async function deleteAccount() {
  const res = await fetch('/api/account', { method: 'DELETE', ...json() }).catch(() => null)
  if (res?.ok) {
    me = { ...me, user: null, hasKey: false, keyHint: null }
    rememberSignedIn(false)
  }
  return !!res?.ok
}

// 디스코드에서 돌아왔을 때 주소의 ?login= 결과를 한 번 읽고 지운다
const LOGIN_MESSAGES: Record<string, string> = {
  cancelled: '디스코드 로그인을 취소했어요.',
  expired: '로그인 시간이 지났거나 확인하지 못했어요. 다시 해 주세요.',
  not_member: '코디세이 디스코드 서버 멤버만 디스코드로 로그인할 수 있어요.',
  no_role: '코디세이 참가자 역할이 있는 사람만 디스코드로 로그인할 수 있어요. "키만 넣고 쓰기"로는 쓸 수 있어요.',
  error: '디스코드 로그인 중 문제가 생겼어요. 잠시 뒤 다시 해 주세요.',
  off: '디스코드 로그인이 아직 준비되지 않았어요.',
  consent: '개인정보 수집 · 이용 안내에 동의해야 디스코드로 로그인할 수 있어요.',
}

export function takeLoginResult(): { ok: boolean; message: string } | null {
  if (typeof window === 'undefined') return null
  const url = new URL(window.location.href)
  const v = url.searchParams.get('login')
  if (!v) return null
  url.searchParams.delete('login')
  window.history.replaceState(null, '', url.pathname + url.search + url.hash)
  return v === 'ok' ? { ok: true, message: '' } : { ok: false, message: LOGIN_MESSAGES[v] ?? LOGIN_MESSAGES.error }
}
