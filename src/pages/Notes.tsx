import { useEffect, useState, type FormEvent } from 'react'
import { Pencil, Trash2 } from 'lucide-react'
import { deleteNote, listNotes, listRooms, newId, saveNote } from '../lib/db'
import type { Note, Room } from '../lib/types'

// 학습 노트 (KITA "기억 노트"의 새 쓰임): 오개념 · 배운 것 · 다시 볼 것.
// 방 노트는 그 방에서, 공통 노트는 모든 대화에서 튜터 지시문에 붙는다 (합쳐서 최대 10개, 방 노트 먼저).
export default function Notes({ embedded = false }: { embedded?: boolean }) {
  const [notes, setNotes] = useState<Note[]>([])
  const [rooms, setRooms] = useState<Map<string, Room>>(new Map())
  const [draft, setDraft] = useState('')
  const [editing, setEditing] = useState<{ id: string; text: string } | null>(null)

  useEffect(() => {
    listNotes().then(setNotes)
    listRooms().then((rs) => setRooms(new Map(rs.map((r) => [r.id, r]))))
  }, [])

  async function add(e: FormEvent) {
    e.preventDefault()
    if (!draft.trim()) return
    const now = Date.now()
    await saveNote({ id: newId(), text: draft.trim(), createdAt: now, updatedAt: now })
    setDraft('')
    setNotes(await listNotes())
  }

  async function saveEdit() {
    if (!editing) return
    const n = notes.find((x) => x.id === editing.id)
    if (n && editing.text.trim()) await saveNote({ ...n, text: editing.text.trim(), updatedAt: Date.now() })
    setEditing(null)
    setNotes(await listNotes())
  }

  async function remove(n: Note) {
    if (!confirm('이 노트를 지울까요?')) return
    await deleteNote(n.id)
    setNotes(await listNotes())
  }

  return (
    <section>
      {!embedded && <h1>학습 노트</h1>}
      <p className="sub">틀리게 알고 있던 것, 새로 배운 것, 다시 볼 것을 적어 두세요. 여기서 쓴 노트는 모든 대화에서, 학습 방에서 쓴 노트는 그 방에서 사수가 참고해요.</p>

      <form className="panel" onSubmit={add}>
        <label htmlFor="new-note">새 노트</label>
        <textarea
          id="new-note"
          rows={2}
          placeholder="예: TCP와 UDP 차이를 '연결 여부'로만 알았음 → 순서 보장 · 흐름 제어 · 재전송도 차이"
          value={draft}
          onChange={(e) => setDraft(e.target.value)}
        />
        <button type="submit" className="small" disabled={!draft.trim()}>
          추가
        </button>
      </form>

      {notes.length === 0 ? (
        <p className="hint">아직 노트가 없어요. 대화의 답 아래 "노트에 추가"로도 저장할 수 있어요.</p>
      ) : (
        <ul className="note-list">
          {notes.map((n) => (
            <li key={n.id} className="panel">
              {editing?.id === n.id ? (
                <>
                  <label htmlFor={`edit-${n.id}`} className="sr-only">
                    노트 고치기
                  </label>
                  <textarea id={`edit-${n.id}`} rows={3} value={editing.text} onChange={(e) => setEditing({ ...editing, text: e.target.value })} />
                  <div className="row">
                    <button className="small" onClick={saveEdit}>
                      저장
                    </button>
                    <button className="small secondary" onClick={() => setEditing(null)}>
                      취소
                    </button>
                  </div>
                </>
              ) : (
                <>
                  <p className="note-text">{n.text}</p>
                  <div className="row-between">
                    <span className="hint">
                      {new Date(n.updatedAt).toLocaleDateString('ko-KR')}
                      {n.roomId ? ` · ${rooms.get(n.roomId)?.unit ?? '지운 방'} 방 노트` : ' · 공통 노트'}
                    </span>
                    <span className="row">
                      <button className="icon-button" onClick={() => setEditing({ id: n.id, text: n.text })}>
                        <Pencil size={14} aria-hidden /> 고치기
                      </button>
                      <button className="icon-button" onClick={() => remove(n)}>
                        <Trash2 size={14} aria-hidden /> 지우기
                      </button>
                    </span>
                  </div>
                </>
              )}
            </li>
          ))}
        </ul>
      )}
    </section>
  )
}
