import { useEffect, useRef, useState } from 'react'
import { Link, NavLink, useLocation, useMatch, useNavigate } from 'react-router-dom'
import { ChevronsLeft, ChevronsRight, FileDown, History, Library, Pencil, Plus, Settings as SettingsIcon, Settings2, Star, X } from 'lucide-react'
import ExportDialog from './ExportDialog'
import TokenPolicy from './TokenPolicy'
import VisitorCount from './VisitorCount'
import { MAX_TITLE, cleanTitle, deleteConversation, renameConversation, starConversation } from '../lib/db'
import { ago } from '../lib/time'
import type { Conversation } from '../lib/types'
import { useWorkspace } from '../lib/workspace'

const NAV = [
  { to: '/history', label: '학습 기록', icon: History },
  { to: '/favorites', label: '즐겨찾기', icon: Star },
  { to: '/materials', label: '학습 자료', icon: Library },
  { to: '/settings', label: '설정', icon: SettingsIcon },
] as const

// 앱 왼쪽 막대: 새 대화 · 메뉴 · 최근 대화(학습 방 고르기 포함)
// 넓은 화면은 펼침 ↔ 아이콘 막대, 좁은 화면(휴대폰)은 위쪽 ☰ 로 여는 서랍.
export default function Sidebar() {
  const ws = useWorkspace()
  const { rooms, convs, roomId, narrow, collapsed, drawer, setDrawer } = ws
  const navigate = useNavigate()
  const { pathname } = useLocation()
  const activeId = useMatch('/c/:id')?.params.id
  const [exporting, setExporting] = useState(false)
  const asideRef = useRef<HTMLElement>(null)

  // 서랍: 화면을 옮기면 닫고, 열면 안으로 초점, Esc 로 닫기
  useEffect(() => setDrawer(false), [pathname, setDrawer])
  useEffect(() => {
    if (!narrow || !drawer) return
    const back = document.activeElement as HTMLElement | null
    asideRef.current?.querySelector<HTMLElement>('a, button')?.focus()
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && setDrawer(false)
    document.addEventListener('keydown', onKey)
    document.body.classList.add('drawer-open')
    return () => {
      document.removeEventListener('keydown', onKey)
      document.body.classList.remove('drawer-open')
      back?.focus?.()
    }
  }, [narrow, drawer, setDrawer])

  const rail = !narrow && collapsed // 아이콘만
  const hidden = narrow && !drawer

  function pickRoom(v: string) {
    if (v === '__new') return navigate('/room/new')
    ws.setRoomId(v)
    navigate('/') // 방을 바꾸면 그 방의 새 대화로
  }

  // 대화 이름 바꾸기 (목록 안에서 바로)
  const [editing, setEditing] = useState<string | null>(null)
  const [draft, setDraft] = useState('')
  async function finishRename(c: Conversation, value: string) {
    if (editing !== c.id) return // Enter 뒤 blur 가 한 번 더 부르는 것 막기
    setEditing(null)
    if (cleanTitle(value) && cleanTitle(value) !== c.title) {
      await renameConversation(c.id, value)
      ws.reload()
    }
  }
  async function remove(c: Conversation) {
    if (!confirm(`"${c.title}" 대화를 지울까요? 되돌릴 수 없어요.`)) return
    await deleteConversation(c.id)
    if (c.id === activeId) navigate('/')
    ws.reload()
  }
  async function star(c: Conversation) {
    await starConversation(c.id, !c.starred)
    ws.reload()
  }

  const room = rooms.find((r) => r.id === roomId)
  const list = roomId ? convs.filter((c) => c.roomId === roomId) : convs

  return (
    <>
      {narrow && drawer && <div className="drawer-backdrop" onClick={() => setDrawer(false)} aria-hidden />}
      <aside
        ref={asideRef}
        id="app-sidebar"
        className={['sidebar', rail && 'rail', narrow && 'drawer', hidden && 'hidden'].filter(Boolean).join(' ')}
        aria-label="메뉴와 대화 이력"
        hidden={hidden}
      >
        <div className="sidebar-head">
          <Link to="/" className={rail ? 'side-new icon-only' : 'side-new'} aria-label="새 대화" title={rail ? '새 대화' : undefined}>
            <Plus size={17} aria-hidden />
            {!rail && <span>새 대화</span>}
            {!rail && !narrow && <kbd className="side-kbd">Alt N</kbd>}
          </Link>
          {narrow ? (
            <button className="icon-button" onClick={() => setDrawer(false)} aria-label="메뉴 닫기">
              <X size={18} aria-hidden />
            </button>
          ) : (
            <button className="icon-button side-toggle" onClick={ws.toggleCollapsed} aria-label={collapsed ? '사이드바 펼치기' : '사이드바 접기'} title={collapsed ? '펼치기' : '접기'}>
              {collapsed ? <ChevronsRight size={18} aria-hidden /> : <ChevronsLeft size={18} aria-hidden />}
            </button>
          )}
        </div>

        <nav className="side-nav" aria-label="메뉴">
          {NAV.map(({ to, label, icon: Icon }) => (
            <NavLink key={to} to={to} className="side-link" aria-label={rail ? label : undefined} title={rail ? label : undefined}>
              <Icon size={17} aria-hidden />
              {!rail && <span>{label}</span>}
            </NavLink>
          ))}
        </nav>

        {!rail && (
          <div className="side-recent">
            <div className="side-section">
              <h2>최근 대화</h2>
              <span className="side-count">{list.length}건</span>
            </div>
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
                              e.stopPropagation()
                              setEditing(null)
                            }
                          }}
                        />
                        <span>Enter 저장 · Esc 취소</span>
                      </form>
                    </li>
                  ) : (
                    <li key={c.id} className={c.id === activeId ? 'conv-item active' : 'conv-item'}>
                      <Link to={`/c/${c.id}`} aria-current={c.id === activeId ? 'page' : undefined}>
                        <b>
                          {c.starred && <Star size={12} className="conv-star" aria-label="즐겨찾기" />}
                          {c.title}
                        </b>
                        <span>
                          {ago(c.updatedAt)} · 메시지 {c.count}개
                        </span>
                      </Link>
                      <div className="conv-actions">
                        <button className="icon-button" onClick={() => star(c)} aria-label={`${c.title} ${c.starred ? '즐겨찾기 빼기' : '즐겨찾기'}`} aria-pressed={!!c.starred} title={c.starred ? '즐겨찾기 빼기' : '즐겨찾기'}>
                          <Star size={13} aria-hidden className={c.starred ? 'filled' : undefined} />
                        </button>
                        <button
                          className="icon-button"
                          onClick={() => {
                            setDraft(c.title)
                            setEditing(c.id)
                          }}
                          aria-label={`${c.title} 대화 이름 바꾸기`}
                          title="이름 바꾸기"
                        >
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
            <VisitorCount />
            <TokenPolicy className="token-policy-side" />
          </div>
        )}
      </aside>
      {exporting && room && <ExportDialog room={room} onClose={() => setExporting(false)} onSaved={ws.reload} />}
    </>
  )
}
