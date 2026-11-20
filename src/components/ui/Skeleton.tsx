// 불러오는 동안 보여 줄 자리 (디자인 시스템). 모션 줄이기 설정이면 반짝임 없이 회색 칸만.
export default function Skeleton({ lines = 1, width, height = 14, radius = 6 }: { lines?: number; width?: number | string; height?: number; radius?: number }) {
  return (
    <span className="skeleton-group" aria-hidden>
      {Array.from({ length: lines }, (_, i) => (
        <span key={i} className="skeleton" style={{ width: i === lines - 1 && lines > 1 ? '60%' : (width ?? '100%'), height, borderRadius: radius }} />
      ))}
    </span>
  )
}
