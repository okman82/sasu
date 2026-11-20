// 방문자 수 (첫 화면에 표시, 세기는 앱을 열 때마다): 이 브라우저는 하루에 한 번만 센다 (오늘 이미 셌으면 숫자만 읽는다).
// 보내는 것은 { count: true | false } 뿐 — 키 · 대화 · 기기 정보는 보내지 않는다.
export interface VisitCount {
  today: number
  total: number
}

const SEEN = 'sasu-visit-day'

export function kstDay(now = Date.now()) {
  return new Date(now + 9 * 3600_000).toISOString().slice(0, 10)
}

function seenToday(day: string) {
  try {
    return localStorage.getItem(SEEN) === day
  } catch {
    return false
  }
}

function markSeen(day: string) {
  try {
    localStorage.setItem(SEEN, day)
  } catch {
    /* 저장이 막혀도 숫자는 보여 준다 */
  }
}

let pending: Promise<VisitCount | null> | null = null

// 한 번 연 화면에서는 한 번만 부른다 (React 개발 모드의 두 번 실행 · 화면 이동 대비)
export function loadVisits(): Promise<VisitCount | null> {
  pending ??= (async () => {
    const day = kstDay()
    const count = !seenToday(day)
    try {
      const res = await fetch('/api/visit', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ count }),
      })
      if (!res.ok) return null
      const data = (await res.json()) as { enabled?: boolean; today?: number; total?: number; day?: string }
      if (!data.enabled) return null
      if (count) markSeen(data.day ?? day)
      return { today: Number(data.today) || 0, total: Number(data.total) || 0 }
    } catch {
      return null
    }
  })()
  return pending
}
