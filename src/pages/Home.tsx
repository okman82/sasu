import { useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import { Bug, FolderPlus, GraduationCap, MessageCircleQuestion, ScanSearch, Trash2, Zap } from 'lucide-react'
import { MODES, modeInfo } from '../lib/modes'
import { deleteConversation, getSettings, listConversations, listRooms, monthUsage } from '../lib/db'
import { resolveModel, thisMonth } from '../lib/ai'
import { modelInfo } from '../lib/models'
import InstallPanel from '../components/InstallPanel'
import type { Conversation, ModeId, Room, Settings } from '../lib/types'

const ICONS: Record<ModeId, typeof Zap> = {
  quick: Zap,
  learn: GraduationCap,
  socratic: MessageCircleQuestion,
  debug: Bug,
  review: ScanSearch,
}

function when(at: number) {
  const d = new Date(at)
  const today = new Date()
  return d.toDateString() === today.toDateString()
    ? d.toLocaleTimeString('ko-KR', { hour: '2-digit', minute: '2-digit' })
    : d.toLocaleDateString('ko-KR', { month: 'short', day: 'numeric' })
}

export default function Home() {
  const [convs, setConvs] = useState<Conversation[] | null>(null)
  const [rooms, setRooms] = useState<Room[]>([])
  const [settings, setSettings] = useState<Settings | null>(null)
  const [used, setUsed] = useState(0)

  useEffect(() => {
    listConversations().then(setConvs)
    listRooms().then(setRooms)
    getSettings().then(setSettings)
    monthUsage(thisMonth()).then(setUsed)
  }, [])

  async function remove(c: Conversation) {
    if (!confirm(`"${c.title}" 대화를 지울까요? 되돌릴 수 없어요.`)) return
    await deleteConversation(c.id)
    setConvs(await listConversations())
  }

  const limit = settings?.monthlyLimit ?? 1
  const percent = Math.min(100, (used / limit) * 100)
  const roomById = new Map(rooms.map((r) => [r.id, r]))
  const countByRoom = new Map<string, number>()
  for (const c of convs ?? []) if (c.roomId) countByRoom.set(c.roomId, (countByRoom.get(c.roomId) ?? 0) + 1)

  // 과목별로 묶기 (최근에 쓴 과목이 위로)
  const subjects: { name: string; rooms: Room[] }[] = []
  for (const r of rooms) {
    const g = subjects.find((s) => s.name === r.subject)
    if (g) g.rooms.push(r)
    else subjects.push({ name: r.subject, rooms: [r] })
  }

  return (
    <section>
      <div className="home-head">
        <div>
          <p className="eyebrow">$ whoami</p>
          <h1>오늘은 뭘 파 볼까요?</h1>
        </div>
        <Link to="/settings" className="usage-chip" title="이번 달 사용량">
          <span className="usage-bar">
            <span style={{ width: `${percent}%` }} />
          </span>
          {percent < 1 && used > 0 ? '1% 미만' : `${percent.toFixed(0)}%`} 사용
        </Link>
      </div>

      <div className="section-head">
        <h2>학습 방</h2>
        <Link to="/room/new" className="button small">
          <FolderPlus size={16} aria-hidden /> 새 방
        </Link>
      </div>
      {rooms.length === 0 ? (
        <Link to="/room/new" className="room-empty">
          <FolderPlus size={22} aria-hidden />
          <b>과목 · 단원별 학습 방을 만들어 보세요</b>
          <span>예: 네트워크 › TCP와 UDP — 대화와 노트가 한곳에 모이고, 언제든 README.md로 내려받을 수 있어요.</span>
        </Link>
      ) : (
        <div className="subject-groups">
          {subjects.map((s) => (
            <div key={s.name} className="subject-group">
              <p className="subject-name">{s.name}</p>
              <div className="room-grid">
                {s.rooms.map((r) => (
                  <Link key={r.id} to={`/room/${r.id}`} className="room-card">
                    <b>{r.unit}</b>
                    {r.goal && <span className="room-card-goal">{r.goal}</span>}
                    <span className="room-card-meta">
                      대화 {countByRoom.get(r.id) ?? 0} · {when(r.updatedAt)}
                    </span>
                  </Link>
                ))}
              </div>
            </div>
          ))}
        </div>
      )}

      <div className="section-head">
        <h2>빠른 질문</h2>
        <span className="hint">방 없이 바로 물어보기</span>
      </div>
      <div className="mode-grid">
        {MODES.map((m) => {
          const Icon = ICONS[m.id]
          const model = settings ? resolveModel({ mode: m.id }, settings) : m.defaultModel
          return (
            <Link key={m.id} to={`/chat/new?mode=${m.id}`} className={`mode-card mode-${m.id}`}>
              <span className="mode-icon">
                <Icon size={20} aria-hidden />
              </span>
              <b>{m.label}</b>
              <span className="mode-desc">{m.short}</span>
              <span className="mode-model">{modelInfo(model)?.label ?? model}</span>
            </Link>
          )
        })}
      </div>

      <article className="panel">
        <h2>최근 대화</h2>
        {convs === null ? (
          <p className="hint">불러오는 중…</p>
        ) : convs.length === 0 ? (
          <p className="hint">아직 대화가 없어요.</p>
        ) : (
          <ul className="conv-list">
            {convs.slice(0, 20).map((c) => {
              const r = c.roomId ? roomById.get(c.roomId) : undefined
              return (
                <li key={c.id}>
                  <Link to={`/chat/${c.id}`}>
                    <span className={`tag tag-${c.mode}`}>{modeInfo(c.mode).label}</span>
                    <span className="conv-title">
                      {r && <span className="conv-room">{r.unit} › </span>}
                      {c.title}
                    </span>
                    <span className="conv-when">{when(c.updatedAt)}</span>
                  </Link>
                  <button className="icon-button" onClick={() => remove(c)} aria-label={`${c.title} 대화 지우기`}>
                    <Trash2 size={15} aria-hidden />
                  </button>
                </li>
              )
            })}
          </ul>
        )}
      </article>

      <InstallPanel />
    </section>
  )
}
