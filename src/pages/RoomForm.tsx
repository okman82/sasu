import { useEffect, useState, type FormEvent } from 'react'
import { useNavigate, useParams } from 'react-router-dom'
import { Trash2 } from 'lucide-react'
import { SUBJECTS, unitsOf } from '../data/subjects'
import { MODES } from '../lib/modes'
import { deleteNote, deleteRoom, getRoom, listNotes, listRoomConversations, newId, saveNote, saveRoom } from '../lib/db'
import type { ModeId, Note, Room } from '../lib/types'

// 학습 방 만들기 · 설정 (/room/new, /room/:id/edit)
export default function RoomForm() {
  const { id } = useParams()
  const navigate = useNavigate()
  const [room, setRoom] = useState<Room | null>(null)
  const [subject, setSubject] = useState('')
  const [unit, setUnit] = useState('')
  const [goal, setGoal] = useState('')
  const [mode, setMode] = useState<ModeId>('learn')
  const [missing, setMissing] = useState(false)
  const [notes, setNotes] = useState<Note[]>([])
  const [draft, setDraft] = useState('')

  useEffect(() => {
    if (!id) return
    getRoom(id).then((r) => {
      if (!r) return setMissing(true)
      setRoom(r)
      setSubject(r.subject)
      setUnit(r.unit)
      setGoal(r.goal)
      setMode(r.defaultMode)
    })
    listNotes().then((all) => setNotes(all.filter((n) => n.roomId === id)))
  }, [id])

  function open(roomId: string) {
    try {
      window.localStorage.setItem('sasu-room', roomId)
    } catch {
      /* 무시 */
    }
    navigate(`/?room=${roomId}`)
  }

  async function submit(e: FormEvent) {
    e.preventDefault()
    if (!subject.trim() || !unit.trim()) return
    const now = Date.now()
    const base = { subject: subject.trim(), unit: unit.trim(), goal: goal.trim(), defaultMode: mode, updatedAt: now }
    const next: Room = room ? { ...room, ...base } : { id: newId(), ...base, createdAt: now }
    await saveRoom(next)
    open(next.id)
  }

  async function addNote(e: FormEvent) {
    e.preventDefault()
    if (!draft.trim() || !room) return
    const now = Date.now()
    const n: Note = { id: newId(), roomId: room.id, text: draft.trim(), createdAt: now, updatedAt: now }
    await saveNote(n)
    setNotes([n, ...notes])
    setDraft('')
  }

  async function removeNote(n: Note) {
    if (!confirm('이 노트를 지울까요?')) return
    await deleteNote(n.id)
    setNotes(notes.filter((x) => x.id !== n.id))
  }

  async function removeRoom() {
    if (!room) return
    const count = (await listRoomConversations(room.id)).length
    if (!confirm(`"${room.subject} › ${room.unit}" 방과 대화 ${count}개, 노트 ${notes.length}개를 모두 지울까요? 되돌릴 수 없어요.`)) return
    await deleteRoom(room.id)
    try {
      window.localStorage.removeItem('sasu-room')
    } catch {
      /* 무시 */
    }
    navigate('/', { replace: true })
  }

  if (missing) return <p className="error">방을 찾을 수 없어요.</p>

  const suggestions = unitsOf(subject.trim())

  return (
    <section>
      <h1>{room ? '학습 방 설정' : '새 학습 방'}</h1>
      <p className="sub">과목 · 단원마다 방을 만들면 그 방의 대화가 한곳에 모이고, 언제든 README.md로 내려받을 수 있어요.</p>

      <form className="panel" onSubmit={submit}>
        <label htmlFor="subject">과목</label>
        <div className="chip-row" role="group" aria-label="과목 예시">
          {SUBJECTS.map((s) => (
            <button type="button" key={s.name} className={subject === s.name ? 'chip selected' : 'chip'} aria-pressed={subject === s.name} onClick={() => setSubject(s.name)}>
              {s.name}
            </button>
          ))}
        </div>
        <input id="subject" placeholder="직접 입력해도 돼요 (예: 쿠버네티스)" value={subject} maxLength={40} onChange={(e) => setSubject(e.target.value)} />

        <label htmlFor="unit">단원</label>
        {suggestions.length > 0 && (
          <div className="chip-row" role="group" aria-label="단원 예시">
            {suggestions.map((u) => (
              <button type="button" key={u} className={unit === u ? 'chip selected' : 'chip'} aria-pressed={unit === u} onClick={() => setUnit(u)}>
                {u}
              </button>
            ))}
          </div>
        )}
        <input id="unit" placeholder="예: TCP와 UDP" value={unit} maxLength={60} onChange={(e) => setUnit(e.target.value)} />

        <label htmlFor="goal">이 방의 목표 (선택)</label>
        <textarea id="goal" rows={2} maxLength={300} placeholder="예: TIME_WAIT 를 면접에서 설명할 수 있게" value={goal} onChange={(e) => setGoal(e.target.value)} />

        <label htmlFor="room-mode">새 대화의 기본 모드</label>
        <select id="room-mode" value={mode} onChange={(e) => setMode(e.target.value as ModeId)}>
          {MODES.map((m) => (
            <option key={m.id} value={m.id}>
              {m.label} — {m.short}
            </option>
          ))}
        </select>

        <div className="row form-actions">
          <button type="submit" disabled={!subject.trim() || !unit.trim()}>
            {room ? '저장' : '방 만들기'}
          </button>
          <button type="button" className="secondary" onClick={() => navigate(-1)}>
            취소
          </button>
        </div>
      </form>

      {room && (
        <>
          <article className="panel">
            <h2>이 방의 학습 노트</h2>
            <p className="sub">이 방에서 대화할 때 사수가 먼저 참고해요.</p>
            {notes.length > 0 && (
              <ul className="room-notes">
                {notes.map((n) => (
                  <li key={n.id}>
                    <span>{n.text}</span>
                    <button className="icon-button" onClick={() => removeNote(n)} aria-label="노트 지우기">
                      <Trash2 size={14} aria-hidden />
                    </button>
                  </li>
                ))}
              </ul>
            )}
            <form onSubmit={addNote} className="row note-add">
              <label htmlFor="room-note" className="sr-only">
                새 노트
              </label>
              <input id="room-note" placeholder="예: TIME_WAIT 는 먼저 끊는 쪽에 생김" value={draft} onChange={(e) => setDraft(e.target.value)} />
              <button type="submit" className="small" disabled={!draft.trim()}>
                추가
              </button>
            </form>
          </article>

          <article className="panel">
            <h2>방 지우기</h2>
            <p className="sub">방과 그 안의 대화 · 노트가 모두 지워져요. 먼저 README.md로 내려받아 두세요.</p>
            <button className="small danger" onClick={removeRoom}>
              <Trash2 size={14} aria-hidden /> 이 방 지우기
            </button>
          </article>
        </>
      )}
    </section>
  )
}
