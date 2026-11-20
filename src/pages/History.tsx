import { useMemo, useState } from 'react'
import { Link } from 'react-router-dom'
import { History as HistoryIcon, Search } from 'lucide-react'
import ConvCards, { groupByDay } from '../components/ConvCards'
import { MODES } from '../lib/modes'
import type { ModeId } from '../lib/types'
import { useWorkspace } from '../lib/workspace'
import Skeleton from '../components/ui/Skeleton'
import StudySummary from '../components/StudySummary'

// 학습 기록: 지금까지 한 대화를 날짜별로 · 제목 찾기 · 모드 · 방으로 거르기
export default function History() {
  const { convs, rooms, reload, loaded } = useWorkspace()
  const [q, setQ] = useState('')
  const [mode, setMode] = useState<ModeId | ''>('')
  const [room, setRoom] = useState('')

  const list = useMemo(() => {
    const words = q.trim().toLowerCase()
    return convs.filter((c) => (!words || c.title.toLowerCase().includes(words)) && (!mode || c.mode === mode) && (!room || (room === '__none' ? !c.roomId : c.roomId === room)))
  }, [convs, q, mode, room])

  return (
    <section>
      <h1 className="page-title">
        <HistoryIcon size={22} aria-hidden /> 학습 기록
      </h1>
      <p className="sub">이 기기에서 한 대화 {convs.length}건. 제목으로 찾고 모드 · 학습 방으로 거를 수 있어요.</p>

      {convs.length > 0 && <StudySummary convs={convs} />}

      <div className="filter-bar">
        <label className="search-field">
          <Search size={16} aria-hidden />
          <span className="sr-only">대화 제목 찾기</span>
          <input type="search" placeholder="대화 제목 찾기" value={q} onChange={(e) => setQ(e.target.value)} />
        </label>
        <label className="sr-only" htmlFor="history-mode">
          모드
        </label>
        <select id="history-mode" value={mode} onChange={(e) => setMode(e.target.value as ModeId | '')}>
          <option value="">모든 모드</option>
          {MODES.map((m) => (
            <option key={m.id} value={m.id}>
              {m.label}
            </option>
          ))}
        </select>
        <label className="sr-only" htmlFor="history-room">
          학습 방
        </label>
        <select id="history-room" value={room} onChange={(e) => setRoom(e.target.value)}>
          <option value="">모든 방</option>
          <option value="__none">빠른 질문 (방 밖)</option>
          {rooms.map((r) => (
            <option key={r.id} value={r.id}>
              {r.subject} › {r.unit}
            </option>
          ))}
        </select>
      </div>

      {!loaded ? (
        <Skeleton lines={4} />
      ) : list.length === 0 ? (
        <div className="empty-card">
          {convs.length === 0 ? (
            <>
              아직 대화가 없어요. <Link to="/">새 대화</Link>에서 첫 질문을 해 보세요.
            </>
          ) : (
            '조건에 맞는 대화가 없어요.'
          )}
        </div>
      ) : (
        groupByDay(list).map(([label, items]) => (
          <div key={label} className="conv-group">
            <h2 className="group-title">
              {label} <span>{items.length}</span>
            </h2>
            <ConvCards items={items} rooms={rooms} onChanged={reload} />
          </div>
        ))
      )}
    </section>
  )
}
