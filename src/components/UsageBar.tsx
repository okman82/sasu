import { useEffect, useState } from 'react'
import { CircleHelp } from 'lucide-react'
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
        title="이 브라우저에서 이번 달 쓴 양이에요 (모델별 차감 배수 반영). 다른 기기 · 앱에서 같은 키로 쓴 양은 코디세이 콘솔에서 확인하세요. 한도는 설정에서 바꿀 수 있어요."
      >
        <CircleHelp size={18} aria-label="사용량 설명" />
      </span>
    </div>
  )
}
