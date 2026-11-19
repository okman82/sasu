import { useEffect, useState } from 'react'
import { Users } from 'lucide-react'
import { loadVisits, type VisitCount } from '../lib/visits'

// 첫 화면: 오늘 방문자 · 누적 방문자. 저장소가 없거나 실패하면 아무것도 보이지 않는다.
export default function VisitorCount() {
  const [n, setN] = useState<VisitCount | null>(null)
  useEffect(() => {
    let alive = true
    loadVisits().then((v) => alive && setN(v))
    return () => {
      alive = false
    }
  }, [])
  if (!n) return null
  return (
    <p className="visitors" aria-label={`오늘 방문자 ${n.today}명, 누적 방문자 ${n.total}명`}>
      <Users size={14} aria-hidden />
      <span>
        오늘 방문자 <b>{n.today.toLocaleString()}</b>
      </span>
      <span className="visitors-dot" aria-hidden>
        ·
      </span>
      <span>
        누적 방문자 <b>{n.total.toLocaleString()}</b>
      </span>
    </p>
  )
}
