import { Link } from 'react-router-dom'
import { MessageCircle, TriangleAlert } from 'lucide-react'

// 토큰이 부족할 때 안내: 디스코드 퍼실 문의 게시판에서 네이토 API 토큰 충전 요청 (학습 활동만 지원)
// - reason: 대화 · 내려받기에서 토큰이 막혔을 때 그 까닭 한 줄 (없으면 평소 안내)
export default function TopUpNotice({ reason, detail, compact = false }: { reason?: string; detail?: string; compact?: boolean }) {
  return (
    <div className={reason ? 'topup topup-alert' : 'topup'} role={reason ? 'alert' : undefined}>
      {reason && (
        <p className="topup-reason">
          <TriangleAlert size={16} aria-hidden /> <b>{reason}</b>
          {detail && <span className="topup-detail"> ({detail})</span>}
        </p>
      )}
      <p className="topup-title">
        <MessageCircle size={15} aria-hidden /> 토큰이 부족할 때
      </p>
      <ul>
        <li>
          디스코드 <b>퍼실 문의 게시판</b>에 <b>네이토 API 토큰 충전</b>을 요청할 수 있어요.
        </li>
        <li className="topup-limit">
          단, <b>학습 활동</b>에 쓴 토큰만 지원해요. <b>미션과 무관한 곳</b>에서 쓴 경우 충전이 <b>제한</b>돼요.
        </li>
        {!compact && (
          <li>
            충전받은 뒤에는 <Link to="/settings#usage">설정 → 이번 달 사용량</Link>에서 한도를 늘리거나 콘솔 숫자로 맞춰 주세요.
          </li>
        )}
      </ul>
    </div>
  )
}
