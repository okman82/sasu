import { useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import { CircleHelp, TriangleAlert } from 'lucide-react'
import { USAGE_EVENT, thisMonth } from '../lib/ai'
import { getSettings, monthUsage } from '../lib/db'

// 화면 맨 위 "토큰 사용량" 막대 (차감 배수 반영 · 이 브라우저에서 이번 달 쓴 양)
export default function UsageBar() {
  const [used, setUsed] = useState(0)
  const [limit, setLimit] = useState(0)

  useEffect(() => {
    const load = () => {
      monthUsage(thisMonth()).then(setUsed)
      getSettings().then((s) => setLimit(s.monthlyLimit))
    }
    load()
    window.addEventListener(USAGE_EVENT, load)
    return () => window.removeEventListener(USAGE_EVENT, load)
  }, [])

  if (!limit) return null
  const pct = Math.min(100, (used / limit) * 100)
  return (
    <>
    <div className="usage">
      <span className="usage-dot" aria-hidden />
      <span className="usage-label">토큰 사용량</span>
      <span className="usage-nums">
        <b>{Math.round(used).toLocaleString()}</b> <span>/ {limit.toLocaleString()}</span>
      </span>
      <div className={pct >= 80 ? 'usage-track warn' : 'usage-track'} role="progressbar" aria-valuenow={Math.round(pct)} aria-valuemin={0} aria-valuemax={100} aria-label="이번 달 토큰 사용량">
        <div style={{ width: `${pct}%` }} />
      </div>
      <span className="usage-pct">{pct > 0 && pct < 1 ? '1% 미만' : `${Math.round(pct)}%`}</span>
      <span
        className="usage-help"
        title="이 기기에서 쓴 양이에요 (차감 배수 반영). 사수는 Codyssey의 실제 사용량을 받아 올 수 없어서, 학습 네이토 · 다른 기기에서 쓴 양은 빠져 있어요. 설정 → 이번 달 사용량에서 콘솔 숫자로 맞출 수 있어요. 기본 한도는 네이토 API 기본 지급량 1,000,000토큰이에요."
      >
        <CircleHelp size={18} aria-label="사용량 설명" />
      </span>
    </div>
    {pct >= 80 && (
      <div className="usage-alert" role="status">
        <TriangleAlert size={15} aria-hidden />
        {pct >= 100 ? '이번 달 토큰을 다 쓴 것으로 보여요.' : '이번 달 토큰의 80%를 넘었어요.'} 디스코드 퍼실 문의 게시판에서 충전을 요청할 수 있어요 (학습 활동만 지원).
        <Link to="/settings#usage">자세히</Link>
      </div>
    )}
    </>
  )
}
