// 앱을 "새로 연" 것인지 판단한다 → 새로 열었으면 메인 화면(새 대화 + 대화 이력 펼침)에서 시작.
// - 창 · 탭을 닫았다 열면 sessionStorage 가 비어 있다
// - 브라우저가 탭을 복원하면 sessionStorage 도 돌아오므로, 마지막으로 쓴 지 30분이 넘었으면 새로 연 것으로 본다
// - 쓰는 중 새로고침은 새로 연 것이 아니다 (보던 화면 그대로)
const FLAG = 'sasu-session'
const LAST_SEEN = 'sasu-last-seen'
const IDLE_MS = 30 * 60 * 1000

export function isFreshStart(hadSession: boolean, lastSeen: number, now: number) {
  return !hadSession || !lastSeen || now - lastSeen > IDLE_MS
}

function detect(now = Date.now()) {
  try {
    const hadSession = !!window.sessionStorage.getItem(FLAG)
    const last = Number(window.localStorage.getItem(LAST_SEEN) ?? 0)
    window.sessionStorage.setItem(FLAG, '1')
    return isFreshStart(hadSession, last, now)
  } catch {
    return false
  }
}

const inBrowser = typeof window !== 'undefined'

export const freshStart = inBrowser ? detect() : false

// 마지막으로 쓴 때를 적어 둔다 (1분마다 · 창을 숨기거나 닫을 때)
function touch() {
  try {
    window.localStorage.setItem(LAST_SEEN, String(Date.now()))
  } catch {
    /* 무시 */
  }
}
if (inBrowser) {
  touch()
  setInterval(touch, 60_000)
  window.addEventListener('pagehide', touch)
  document.addEventListener('visibilitychange', touch)
}
