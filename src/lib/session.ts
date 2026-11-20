// 앱을 "새로 연" 것인지 판단한다 → 새로 열었으면 지난 대화 주소 대신 새 대화로 시작하고, 사이드바를 펼친다.
// 새로고침(reload)만 "쓰던 중"으로 본다. 창을 닫았다 열기 · 브라우저 재시작(탭 복원 포함) · 새 탭 · 설치 앱 실행은 모두 새로 연 것.
export function isFreshStart(navigationType: string | undefined) {
  return navigationType !== 'reload'
}

function navigationType() {
  const nav = performance.getEntriesByType('navigation')[0] as PerformanceNavigationTiming | undefined
  return nav?.type
}

export const freshStart = typeof window !== 'undefined' ? isFreshStart(navigationType()) : false
