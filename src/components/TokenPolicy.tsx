import { Info } from 'lucide-react'

// 메인 화면 안내: 네이토 API 토큰 지원 범위 (학습활동만 · 학습활동과 무관한 내용은 충전 제한)
export const TOKEN_POLICY = '네이토 API 토큰은 학습활동에 대해서만 지원하며, 학습활동과 무관한 내용에 사용한 경우 충전이 제한돼요.'

export default function TokenPolicy({ className = '' }: { className?: string }) {
  return (
    <p className={`token-policy ${className}`}>
      <Info size={14} aria-hidden />
      <span>
        네이토 API 토큰은 <b>학습활동</b>에 대해서만 지원하며, <b>학습활동과 무관한 내용</b>에 사용한 경우 충전이 <b>제한</b>돼요.
      </span>
    </p>
  )
}
