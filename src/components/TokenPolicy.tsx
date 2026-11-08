import { Info } from 'lucide-react'

// 메인 화면 안내: 네이토 API 토큰 지원 범위
export default function TokenPolicy({ className = '' }: { className?: string }) {
  return (
    <p className={`token-policy ${className}`}>
      <Info size={14} aria-hidden />
      <span>네이토 API 토큰은 학습 활동 목적으로만 지원됩니다. 학습 활동과 무관한 용도로 사용하실 경우 토큰 충전이 제한될 수 있습니다</span>
    </p>
  )
}
