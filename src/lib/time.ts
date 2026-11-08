// "15분 전", "20시간 전", "2일 전"
export function ago(at: number, now = Date.now()) {
  const s = Math.max(0, Math.round((now - at) / 1000))
  if (s < 60) return '방금'
  const m = Math.round(s / 60)
  if (m < 60) return `${m}분 전`
  const h = Math.round(m / 60)
  if (h < 24) return `${h}시간 전`
  const d = Math.round(h / 24)
  if (d < 30) return `${d}일 전`
  return new Date(at).toLocaleDateString('ko-KR', { year: 'numeric', month: 'short', day: 'numeric' })
}
