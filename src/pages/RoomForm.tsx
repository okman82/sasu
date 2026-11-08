import { useEffect, useState, type FormEvent } from 'react'
import { useNavigate, useParams } from 'react-router-dom'
import { SUBJECTS, unitsOf } from '../data/subjects'
import { MODES } from '../lib/modes'
import { getRoom, newId, saveRoom } from '../lib/db'
import type { ModeId, Room } from '../lib/types'

// 학습 방 만들기 · 고치기 (/room/new, /room/:id/edit)
export default function RoomForm() {
  const { id } = useParams()
  const navigate = useNavigate()
  const [room, setRoom] = useState<Room | null>(null)
  const [subject, setSubject] = useState('')
  const [unit, setUnit] = useState('')
  const [goal, setGoal] = useState('')
  const [mode, setMode] = useState<ModeId>('learn')
  const [missing, setMissing] = useState(false)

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
  }, [id])

  async function submit(e: FormEvent) {
    e.preventDefault()
    if (!subject.trim() || !unit.trim()) return
    const now = Date.now()
    const next: Room = room
      ? { ...room, subject: subject.trim(), unit: unit.trim(), goal: goal.trim(), defaultMode: mode, updatedAt: now }
      : { id: newId(), subject: subject.trim(), unit: unit.trim(), goal: goal.trim(), defaultMode: mode, createdAt: now, updatedAt: now }
    await saveRoom(next)
    navigate(`/room/${next.id}`, { replace: !!room })
  }

  if (missing) return <p className="error">방을 찾을 수 없어요.</p>

  const suggestions = unitsOf(subject.trim())

  return (
    <section>
      <h1>{room ? '학습 방 고치기' : '새 학습 방'}</h1>
      <p className="sub">과목 · 단원마다 방을 만들면, 그 방의 대화와 노트가 한곳에 모이고 언제든 README.md로 내려받을 수 있어요.</p>

      <form className="panel" onSubmit={submit}>
        <label htmlFor="subject">과목</label>
        <div className="chip-row" role="group" aria-label="과목 고르기">
          {SUBJECTS.map((s) => (
            <button
              type="button"
              key={s.name}
              className={subject === s.name ? 'chip selected' : 'chip'}
              aria-pressed={subject === s.name}
              onClick={() => setSubject(s.name)}
            >
              {s.name}
            </button>
          ))}
        </div>
        <input id="subject" placeholder="직접 입력해도 돼요 (예: 쿠버네티스)" value={subject} maxLength={40} onChange={(e) => setSubject(e.target.value)} />

        <label htmlFor="unit">단원</label>
        {suggestions.length > 0 && (
          <div className="chip-row" role="group" aria-label="단원 예시">
            {suggestions.map((u) => (
              <button
                type="button"
                key={u}
                className={unit === u ? 'chip selected' : 'chip'}
                aria-pressed={unit === u}
                onClick={() => setUnit(u)}
              >
                {u}
              </button>
            ))}
          </div>
        )}
        <input id="unit" placeholder="예: TCP와 UDP" value={unit} maxLength={60} onChange={(e) => setUnit(e.target.value)} />

        <label htmlFor="goal">이 방의 목표 (선택)</label>
        <textarea
          id="goal"
          rows={2}
          maxLength={300}
          placeholder="예: 3-way · 4-way 핸드셰이크와 TIME_WAIT 를 면접에서 설명할 수 있게"
          value={goal}
          onChange={(e) => setGoal(e.target.value)}
        />

        <label>새 대화를 열 때 기본 모드</label>
        <div className="choice-row">
          {MODES.map((m) => (
            <button type="button" key={m.id} className={mode === m.id ? 'choice selected' : 'choice'} aria-pressed={mode === m.id} onClick={() => setMode(m.id)}>
              {m.label}
            </button>
          ))}
        </div>

        <div className="row form-actions">
          <button type="submit" disabled={!subject.trim() || !unit.trim()}>
            {room ? '저장' : '방 만들기'}
          </button>
          <button type="button" className="secondary" onClick={() => navigate(-1)}>
            취소
          </button>
        </div>
      </form>
    </section>
  )
}
