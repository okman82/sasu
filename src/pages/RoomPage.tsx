import { useEffect, useRef, useState, type FormEvent, type KeyboardEvent } from 'react'
import { Link, useNavigate, useParams } from 'react-router-dom'
import { ChevronUp, Download, FileText, Pencil, SendHorizonal, Sparkles, Trash2 } from 'lucide-react'
import Markdown from '../components/Markdown'
import ModelPicker from '../components/ModelPicker'
import { MODES, modeInfo, starters } from '../lib/modes'
import { AiError, callTutor, resolveModel } from '../lib/ai'
import { modelInfo } from '../lib/models'
import { estimateCharge, estimateTokens } from '../lib/models'
import { deleteNote, deleteRoom, getRoom, getSettings, listMessages, listNotes, listRoomConversations, loadRoomDump, newId, saveNote, saveRoom } from '../lib/db'
import { downloadText, fileName, roomMarkdown, summaryMessages } from '../lib/exportMd'
import type { Conversation, ModeId, Note, Room, Settings } from '../lib/types'

const when = (at: number) => new Date(at).toLocaleDateString('ko-KR', { month: 'short', day: 'numeric' })

export default function RoomPage() {
  const { id = '' } = useParams()
  const navigate = useNavigate()
  const [room, setRoom] = useState<Room | null | undefined>(undefined)
  const [convs, setConvs] = useState<(Conversation & { count: number })[]>([])
  const [notes, setNotes] = useState<Note[]>([])
  const [draft, setDraft] = useState('')
  const [summaryModel, setSummaryModel] = useState('gpt-5.4-mini')
  const [estimate, setEstimate] = useState(0)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [showSummary, setShowSummary] = useState(false)
  const [exportOpen, setExportOpen] = useState(false) // README 내려받기 칸은 버튼을 눌렀을 때만 연다
  const [mode, setMode] = useState<ModeId>('learn') // 방에서 바로 질문할 때 쓸 모드
  const [question, setQuestion] = useState('')
  const [settings, setSettings] = useState<Settings | null>(null)
  const askRef = useRef<HTMLTextAreaElement>(null)

  async function load() {
    const r = await getRoom(id)
    setRoom(r ?? null)
    if (!r) return
    setMode(r.defaultMode)
    getSettings().then(setSettings)
    const list = await listRoomConversations(id)
    setConvs(await Promise.all(list.map(async (c) => ({ ...c, count: (await listMessages(c.id)).length }))))
    setNotes((await listNotes()).filter((n) => n.roomId === id))
  }

  useEffect(() => {
    load()
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [id])

  // AI 정리본 예상 차감량 (대화 기록 길이로 어림)
  useEffect(() => {
    let alive = true
    loadRoomDump(id).then((dump) => {
      if (!alive || !dump) return
      const { messages } = summaryMessages(dump)
      setEstimate(estimateCharge(summaryModel, estimateTokens(messages.map((m) => m.content).join('\n'))) + 1500)
    })
    return () => {
      alive = false
    }
  }, [id, summaryModel, convs.length])

  // 방에서 바로 질문: 대화 화면을 열고 첫 질문을 자동으로 보낸다
  function ask(e?: FormEvent) {
    e?.preventDefault()
    const t = question.trim()
    if (!t || !room) return
    navigate(`/chat/new?room=${room.id}&mode=${mode}`, { state: { initial: t } })
  }

  function onAskKey(e: KeyboardEvent<HTMLTextAreaElement>) {
    if (e.key === 'Enter' && (e.ctrlKey || e.metaKey)) ask(e)
  }

  function pickStarter(s: string) {
    setQuestion(s)
    requestAnimationFrame(() => {
      const el = askRef.current
      if (!el) return
      el.focus()
      el.setSelectionRange(s.length, s.length)
    })
  }

  async function downloadRaw() {
    const dump = await loadRoomDump(id)
    if (dump) downloadText(fileName(dump.room), roomMarkdown(dump))
  }

  async function makeSummary() {
    const dump = await loadRoomDump(id)
    if (!dump || !dump.conversations.length) return
    setBusy(true)
    setError('')
    try {
      const { messages } = summaryMessages(dump)
      const { content } = await callTutor(summaryModel, 'summary', messages, 5000)
      const next = { ...dump.room, summary: { content, model: summaryModel, at: Date.now() } }
      await saveRoom(next)
      setRoom(next)
      setShowSummary(true)
    } catch (e) {
      setError(e instanceof AiError ? e.message : String(e))
    } finally {
      setBusy(false)
    }
  }

  function downloadSummary() {
    if (!room?.summary) return
    const name = fileName(room).replace(/_README\.md$/, '_정리_README.md')
    const footer = `\n\n---\n> 사수(SASU)가 이 방의 대화를 바탕으로 정리 · ${new Date(room.summary.at).toLocaleString('ko-KR')}\n`
    downloadText(name, room.summary.content.trimEnd() + footer)
  }

  async function addNote(e: FormEvent) {
    e.preventDefault()
    if (!draft.trim()) return
    const now = Date.now()
    await saveNote({ id: newId(), roomId: id, text: draft.trim(), createdAt: now, updatedAt: now })
    setDraft('')
    setNotes((await listNotes()).filter((n) => n.roomId === id))
  }

  async function removeNote(n: Note) {
    if (!confirm('이 노트를 지울까요?')) return
    await deleteNote(n.id)
    setNotes(notes.filter((x) => x.id !== n.id))
  }

  async function removeRoom() {
    if (!room) return
    if (!confirm(`"${room.subject} — ${room.unit}" 방과 그 안의 대화 ${convs.length}개, 노트 ${notes.length}개를 모두 지울까요?`)) return
    if (convs.length && !confirm('되돌릴 수 없어요. 먼저 README.md로 내려받아 두는 걸 권해요. 그래도 지울까요?')) return
    await deleteRoom(room.id)
    navigate('/', { replace: true })
  }

  if (room === undefined) return <p className="hint">불러오는 중…</p>
  if (room === null)
    return (
      <p className="error">
        방을 찾을 수 없어요. <Link to="/">홈으로</Link>
      </p>
    )

  return (
    <section>
      <div className="room-head">
        <div>
          <p className="eyebrow">{room.subject}</p>
          <h1>{room.unit}</h1>
          {room.goal && <p className="sub room-goal">🎯 {room.goal}</p>}
        </div>
        <div className="row">
          <button
            className={exportOpen ? 'small' : 'small secondary'}
            onClick={() => setExportOpen(!exportOpen)}
            disabled={convs.length === 0}
            aria-expanded={exportOpen}
            title={convs.length === 0 ? '대화가 생기면 내려받을 수 있어요' : 'README.md로 내려받기'}
          >
            <FileText size={15} aria-hidden /> README.md
          </button>
          <Link to={`/room/${room.id}/edit`} className="icon-link">
            <Pencil size={14} aria-hidden /> 고치기
          </Link>
          <button className="icon-button" onClick={removeRoom}>
            <Trash2 size={14} aria-hidden /> 방 지우기
          </button>
        </div>
      </div>

      {exportOpen && (
      <article className="panel export">
        <div className="row-between">
          <h2>
            <FileText size={18} aria-hidden /> README.md로 내려받기
          </h2>
          <button className="icon-button" onClick={() => setExportOpen(false)}>
            <ChevronUp size={14} aria-hidden /> 접기
          </button>
        </div>
        <div className="export-grid">
          <div className="export-option">
            <b>기록 그대로</b>
            <p className="hint">목차 · 학습 노트 · 모든 대화를 그대로 담아요. 토큰을 쓰지 않아요.</p>
            <button className="small" onClick={downloadRaw}>
              <Download size={16} aria-hidden /> 내려받기
            </button>
          </div>
          <div className="export-option">
            <b>AI 정리본</b>
            <p className="hint">대화를 공부 노트로 정리해요: 핵심 개념 · 명령어 모음 · 헷갈렸던 것 · 확인 문제.</p>
            <ModelPicker id="summary-model" label="정리에 쓸 모델" value={summaryModel} onChange={setSummaryModel} />
            <div className="row">
              <button className="small" onClick={makeSummary} disabled={busy || convs.length === 0}>
                <Sparkles size={16} aria-hidden /> {busy ? '정리하는 중…' : room.summary ? '다시 정리하기' : '정리하기'}
              </button>
              {room.summary && (
                <button className="small secondary" onClick={downloadSummary}>
                  <Download size={16} aria-hidden /> 정리본 내려받기
                </button>
              )}
            </div>
            <p className="hint">
              예상 차감 약 {estimate.toLocaleString()}토큰
              {room.summary && ` · 마지막 정리 ${new Date(room.summary.at).toLocaleString('ko-KR')}`}
            </p>
          </div>
        </div>
        {error && <p className="error">{error}</p>}
        {room.summary && (
          <details className="summary-preview" open={showSummary} onToggle={(e) => setShowSummary(e.currentTarget.open)}>
            <summary>정리본 미리 보기</summary>
            <Markdown text={room.summary.content} />
          </details>
        )}
        <p className="hint">정리본을 만들어 두면 "기록 그대로" 파일에도 함께 들어가요.</p>
      </article>
      )}

      <form className="panel ask" onSubmit={ask}>
        <h2>{convs.length ? '새 대화 시작' : '이 단원 공부 시작하기'}</h2>
        <div className="chip-row" role="radiogroup" aria-label="학습 모드">
          {MODES.map((m) => (
            <button
              type="button"
              key={m.id}
              role="radio"
              aria-checked={mode === m.id}
              className={mode === m.id ? 'chip selected' : 'chip'}
              onClick={() => setMode(m.id)}
            >
              {m.label}
            </button>
          ))}
        </div>
        <p className="hint mode-explain">
          <b>{modeInfo(mode).label}</b> — {modeInfo(mode).short}
          {settings && ` · ${modelInfo(resolveModel({ mode }, settings))?.label ?? ''}`}
        </p>
        <label htmlFor="room-ask" className="sr-only">
          질문
        </label>
        <textarea
          id="room-ask"
          ref={askRef}
          rows={question.split('\n').length > 3 ? 6 : 3}
          placeholder={`${room.unit}에 대해 궁금한 것을 적어 보세요`}
          value={question}
          onChange={(e) => setQuestion(e.target.value)}
          onKeyDown={onAskKey}
        />
        {!question.trim() && (
          <div className="starters">
            <span className="hint">이렇게 시작해 보세요</span>
            {starters(mode, room.unit).map((s) => (
              <button type="button" key={s} className="starter" onClick={() => pickStarter(s)}>
                {s.split('\n')[0]}
              </button>
            ))}
          </div>
        )}
        <div className="composer-foot">
          <span className="hint">Ctrl + Enter로 보내면 대화 화면이 열리고 바로 답을 받아요</span>
          <button type="submit" className="small" disabled={!question.trim()}>
            <SendHorizonal size={16} aria-hidden /> 질문하기
          </button>
        </div>
      </form>

      {convs.length > 0 && (
        <article className="panel">
          <h2>대화 {convs.length}개</h2>
          <ol className="conv-list numbered">
            {convs.map((c) => (
              <li key={c.id}>
                <Link to={`/chat/${c.id}`}>
                  <span className={`tag tag-${c.mode}`}>{modeInfo(c.mode).label}</span>
                  <span className="conv-title">{c.title}</span>
                  <span className="conv-when">
                    메시지 {c.count} · {when(c.updatedAt)}
                  </span>
                </Link>
              </li>
            ))}
          </ol>
        </article>
      )}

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
    </section>
  )
}
