import { useCallback, useEffect, useState } from 'react'
import { Link, useNavigate, useParams, useSearchParams } from 'react-router-dom'
import { ChevronsLeft, ChevronsRight, FileDown, Pencil, Plus, Settings2, X } from 'lucide-react'
import Chat from './Chat'
import ExportDialog from '../components/ExportDialog'
import TokenPolicy from '../components/TokenPolicy'
import { MAX_TITLE, cleanTitle, countMessages, deleteConversation, getConversation, listConversations, listRooms, renameConversation } from '../lib/db'
import { ago } from '../lib/time'
import type { Conversation, Room } from '../lib/types'
import { freshStart } from '../lib/session'
import { SYNCED } from '../lib/sync'

const ROOM_PREF = 'sasu-room' // 마지막으로 고른 학습 방 (이 기기 편의용)
const SIDEBAR_PREF = 'sasu-sidebar'

function readPref(k: string) {
  try {
    return window.localStorage.getItem(k)
  } catch {
    return null
  }
}
function writePref(k: string, v: string | null) {
  try {
    if (v) window.localStorage.setItem(k, v)
    else window.localStorage.removeItem(k)
  } catch {
    /* 무시 */
  }
}

// 한 화면: 왼쪽 대화 이력(학습 방 고르기 포함) + 오른쪽 대화
export default function Workspace() {
  const { id } = useParams() // 대화 id (없으면 새 대화)
  const [search] = useSearchParams()
  const navigate = useNavigate()
  const [rooms, setRooms] = useState<Room[]>([])
  const [convs, setConvs] = useState<(Conversation & { count: number })[]>([])
  const [roomId, setRoomId] = useState<string>(() => search.get('room') ?? readPref(ROOM_PREF) ?? '')
  // 새로 열었을 때는 대화 이력을 펼쳐서 시작. 쓰는 중에는 접어 둔 상태를 기억한다
  const [collapsed, setCollapsed] = useState(() => (freshStart ? false : readPref(SIDEBAR_PREF) === 'closed' || window.innerWidth < 760))
  const [exporting, setExporting] = useState(false)

  const reload = useCallback(async () => {
    const [rs, cs] = await Promise.all([listRooms(), listConversations()])
    setRooms(rs)
    setConvs(await Promise.all(cs.map(async (c) => ({ ...c, count: await countMessages(c.id) }))))
  }, [])

  useEffect(() => {
    reload()
    // v2 동기화로 다른 기기의 변경을 받아 왔으면 목록을 다시 읽는다
    window.addEventListener(SYNCED, reload)
    return () => window.removeEventListener(SYNCED, reload)
  }, [reload])

  // 대화를 열면 그 대화의 방으로 맞춘다
  useEffect(() => {
    if (!id) return
    getConversation(id).then((c) => {
      if (c) setRoomId(c.roomId ?? '')
    })
  }, [id])

  // 지운 방이 남아 있으면 "전체 대화"로
  useEffect(() => {
    if (roomId && rooms.length && !rooms.some((r) => r.id === roomId)) setRoomId('')
  }, [rooms, roomId])

  function pickRoom(v: string) {
    if (v === '__new') return navigate('/room/new')
    setRoomId(v)
    writePref(ROOM_PREF, v || null)
    navigate('/') // 방을 바꾸면 그 방의 새 대화로
  }

  function toggleSidebar() {
    const next = !collapsed
    setCollapsed(next)
    writePref(SIDEBAR_PREF, next ? 'closed' : null)
  }

  // 대화 이름 바꾸기 (목록 안에서 바로)
  const [editing, setEditing] = useState<string | null>(null)
  const [draft, setDraft] = useState('')
  function startRename(c: Conversation) {
    setDraft(c.title)
    setEditing(c.id)
  }
  async function finishRename(c: Conversation, value: string) {
    if (editing !== c.id) return // Enter 뒤 blur 가 한 번 더 부르는 것 막기
    setEditing(null)
    if (cleanTitle(value) && cleanTitle(value) !== c.title) {
      await renameConversation(c.id, value)
      reload()
    }
  }

  async function remove(c: Conversation) {
    if (!confirm(`"${c.title}" 대화를 지울까요? 되돌릴 수 없어요.`)) return
    await deleteConversation(c.id)
    if (c.id === id) navigate('/')
    reload()
  }

  const room = rooms.find((r) => r.id === roomId)
  const list = roomId ? convs.filter((c) => c.roomId === roomId) : convs

  return (
    <div className="workspace">
      <aside className={collapsed ? 'sidebar collapsed' : 'sidebar'} aria-label="대화 이력">
        <div className="sidebar-head">
          {!collapsed && <h2>대화 이력</h2>}
          {!collapsed && (
            <Link to="/" className="button small" onClick={() => window.innerWidth < 760 && setCollapsed(true)}>
              <Plus size={15} aria-hidden /> 새로생성
            </Link>
          )}
          <button className="icon-button" onClick={toggleSidebar} aria-label={collapsed ? '대화 이력 펼치기' : '대화 이력 접기'}>
            {collapsed ? <ChevronsRight size={18} aria-hidden /> : <ChevronsLeft size={18} aria-hidden />}
          </button>
        </div>

        {!collapsed && (
          <>
            <div className="sidebar-room">
              <label htmlFor="room-select" className="sr-only">
                학습 방
              </label>
              <select id="room-select" value={roomId} onChange={(e) => pickRoom(e.target.value)}>
                <option value="">전체 대화</option>
                {rooms.length > 0 && (
                  <optgroup label="학습 방">
                    {rooms.map((r) => (
                      <option key={r.id} value={r.id}>
                        {r.subject} › {r.unit}
                      </option>
                    ))}
                  </optgroup>
                )}
                <option value="__new">＋ 새 학습 방 만들기</option>
              </select>
              {room && (
                <div className="room-tools">
                  <button onClick={() => setExporting(true)} disabled={list.length === 0} title={list.length ? '' : '대화가 생기면 내려받을 수 있어요'}>
                    <FileDown size={14} aria-hidden /> README.md
                  </button>
                  <Link to={`/room/${room.id}/edit`}>
                    <Settings2 size={14} aria-hidden /> 방 설정
                  </Link>
                </div>
              )}
            </div>

            <div className="sidebar-count">총 {list.length}건</div>
            {list.length === 0 ? (
              <p className="sidebar-empty">{room ? '이 방에는 아직 대화가 없어요.' : '아직 대화가 없어요.'}</p>
            ) : (
              <ul className="conv-items">
                {list.map((c) =>
                  editing === c.id ? (
                    <li key={c.id} className="conv-item editing">
                      <form
                        className="conv-rename"
                        onSubmit={(e) => {
                          e.preventDefault()
                          finishRename(c, draft)
                        }}
                      >
                        <label htmlFor={`rename-${c.id}`} className="sr-only">
                          대화 이름
                        </label>
                        <input
                          id={`rename-${c.id}`}
                          value={draft}
                          maxLength={MAX_TITLE}
                          autoFocus
                          onFocus={(e) => e.currentTarget.select()}
                          onChange={(e) => setDraft(e.target.value)}
                          onBlur={() => finishRename(c, draft)}
                          onKeyDown={(e) => {
                            if (e.key === 'Escape') {
                              e.preventDefault()
                              setEditing(null)
                            }
                          }}
                        />
                        <span>Enter 저장 · Esc 취소</span>
                      </form>
                    </li>
                  ) : (
                    <li key={c.id} className={c.id === id ? 'conv-item active' : 'conv-item'}>
                      <Link to={`/c/${c.id}`} onClick={() => window.innerWidth < 760 && setCollapsed(true)}>
                        <b>{c.title}</b>
                        <span>
                          {ago(c.updatedAt)} · 메시지 {c.count}개
                        </span>
                      </Link>
                      <div className="conv-actions">
                        <button className="icon-button" onClick={() => startRename(c)} aria-label={`${c.title} 대화 이름 바꾸기`} title="이름 바꾸기">
                          <Pencil size={13} aria-hidden />
                        </button>
                        <button className="icon-button" onClick={() => remove(c)} aria-label={`${c.title} 대화 지우기`} title="지우기">
                          <X size={14} aria-hidden />
                        </button>
                      </div>
                    </li>
                  ),
                )}
              </ul>
            )}
            <TokenPolicy className="token-policy-side" />
          </>
        )}
      </aside>

      <Chat convId={id} room={id ? undefined : room} onChanged={reload} onOpenSidebar={collapsed ? toggleSidebar : undefined} />

      {exporting && room && <ExportDialog room={room} onClose={() => setExporting(false)} onSaved={reload} />}
    </div>
  )
}
