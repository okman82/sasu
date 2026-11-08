import { useEffect, useMemo, useRef, useState, type KeyboardEvent } from 'react'
import { Link, useLocation, useNavigate, useParams, useSearchParams } from 'react-router-dom'
import { ChevronLeft, Eye, Lightbulb, NotebookPen, SendHorizonal, ShieldAlert } from 'lucide-react'
import Markdown from '../components/Markdown'
import ModelPicker, { MultiplierBadge } from '../components/ModelPicker'
import { MODES, isModeId, modeInfo } from '../lib/modes'
import { AiError, callTutor, resolveModel } from '../lib/ai'
import { estimateCharge, estimateTokens, modelInfo } from '../lib/models'
import { HINT_TEXT, SOLUTION_TEXT, buildMessages, systemPrompt, titleFrom } from '../lib/prompt'
import { findSecrets, maskSecrets, preview, type SecretHit } from '../lib/secrets'
import {
  getConversation,
  getRoom,
  getSettings,
  listMessages,
  listNotes,
  newId,
  saveConversation,
  saveMessage,
  saveNote,
  touchRoom,
} from '../lib/db'
import type { Conversation, MessageRecord, ModeId, Note, Room, Settings } from '../lib/types'

type Pending = { text: string; request?: MessageRecord['request']; hits: SecretHit[] }

// AI 답에서 "오개념 메모:" 줄을 찾아 노트 초안으로 쓴다.
function noteDraftFrom(content: string, fallback: string) {
  const line = content.split('\n').find((l) => /오개념 메모\s*[:：]/.test(l))
  return line ? line.replace(/^.*오개념 메모\s*[:：]\s*/, '').replace(/\*+/g, '').trim() : fallback
}

export default function Chat() {
  const { id = 'new' } = useParams()
  const [search] = useSearchParams()
  const navigate = useNavigate()
  const location = useLocation()
  const initialRef = useRef<string | null>(null) // 방 화면에서 쓰고 넘어온 첫 질문 (자동으로 보낸다)

  const [conv, setConv] = useState<Conversation | null>(null)
  const [saved, setSaved] = useState(false) // 첫 질문을 보내기 전까지는 저장하지 않는다
  const [messages, setMessages] = useState<MessageRecord[]>([])
  const [settings, setSettings] = useState<Settings | null>(null)
  const [room, setRoom] = useState<Room | undefined>(undefined) // 이 대화가 속한 학습 방
  const [notes, setNotes] = useState<Note[]>([])
  const [text, setText] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [pending, setPending] = useState<Pending | null>(null)
  const [noteFor, setNoteFor] = useState<{ messageId: string; text: string } | null>(null)
  const [noteSaved, setNoteSaved] = useState('')
  const endRef = useRef<HTMLDivElement>(null)
  const justCreated = useRef<string | null>(null) // 첫 질문 뒤 주소만 바뀐 경우 다시 불러오지 않는다

  useEffect(() => {
    if (id === justCreated.current) return
    let alive = true
    ;(async () => {
      const [s, n] = await Promise.all([getSettings(), listNotes()])
      if (!alive) return
      setSettings(s)
      setNotes(n)
      if (id === 'new') {
        const r = search.get('room') ? await getRoom(search.get('room')!) : undefined
        if (!alive) return
        const q = search.get('mode')
        const mode: ModeId = isModeId(q) ? q : (r?.defaultMode ?? 'quick')
        setRoom(r)
        initialRef.current = (location.state as { initial?: string } | null)?.initial?.trim() || null
        setConv({ id: newId(), roomId: r?.id, title: '새 대화', mode, createdAt: Date.now(), updatedAt: Date.now() })
        setSaved(false)
        setMessages([])
        return
      }
      const c = await getConversation(id)
      if (!alive) return
      if (!c) {
        setError('대화를 찾을 수 없어요.')
        return
      }
      setRoom(c.roomId ? await getRoom(c.roomId) : undefined)
      setConv(c)
      setSaved(true)
      setMessages(await listMessages(c.id))
    })()
    return () => {
      alive = false
    }
  }, [id, search])

  // 방 화면에서 넘어온 첫 질문을 한 번만 보낸다 (비밀값이 있으면 평소처럼 경고가 뜬다)
  useEffect(() => {
    const t = initialRef.current
    if (!t || !conv || !settings || saved) return
    initialRef.current = null
    setText(t)
    trySend(t)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [conv, settings, saved])

  useEffect(() => {
    endRef.current?.scrollIntoView({ behavior: 'smooth', block: 'end' })
  }, [messages.length, busy])

  const model = conv && settings ? resolveModel(conv, settings) : ''
  const mode = conv ? modeInfo(conv.mode) : MODES[0]

  // 보내기 전 예상 차감량: 지시문 + 최근 대화 + 지금 쓰는 글
  const estimate = useMemo(() => {
    if (!conv || !settings || !model) return 0
    const sys = estimateTokens(systemPrompt(conv.mode, settings, notes, room))
    const hist = messages.slice(-16).reduce((s, m) => s + estimateTokens(m.content.slice(0, 1500)), 0)
    return estimateCharge(model, sys + hist + estimateTokens(text))
  }, [conv, settings, notes, room, messages, text, model])

  async function updateConv(patch: Partial<Conversation>) {
    if (!conv) return
    const next = { ...conv, ...patch }
    setConv(next)
    if (saved) await saveConversation(next)
  }

  function trySend(raw: string, request?: MessageRecord['request']) {
    const t = raw.trim()
    if (!t || busy || !conv) return
    const hits = request ? [] : findSecrets(t)
    if (hits.length) {
      setPending({ text: t, request, hits })
      return
    }
    void send(t, request)
  }

  async function send(t: string, request?: MessageRecord['request']) {
    if (!conv || !settings) return
    setPending(null)
    setError('')
    setBusy(true)
    let c = conv
    if (!saved) {
      c = { ...conv, title: titleFrom(t), createdAt: Date.now() }
      await saveConversation(c)
      setConv(c)
      setSaved(true)
      justCreated.current = c.id
      navigate(`/chat/${c.id}`, { replace: true })
    }
    const userMsg: MessageRecord = { id: newId(), conversationId: c.id, role: 'user', content: t, request, createdAt: Date.now() }
    await saveMessage(userMsg)
    const history = [...messages, userMsg]
    setMessages(history)
    if (!request) setText('')
    try {
      const useModel = resolveModel(c, settings)
      const { content, totalTokens } = await callTutor(useModel, c.mode, buildMessages(c.mode, settings, notes, history, room))
      const reply: MessageRecord = {
        id: newId(),
        conversationId: c.id,
        role: 'assistant',
        content,
        model: useModel,
        totalTokens,
        createdAt: Date.now(),
      }
      await saveMessage(reply)
      setMessages([...history, reply])
      const next = { ...c, updatedAt: Date.now() }
      await saveConversation(next)
      setConv(next)
      if (c.roomId) await touchRoom(c.roomId)
    } catch (e) {
      setError(e instanceof AiError ? e.message : `문제가 생겼어요: ${e instanceof Error ? e.message : String(e)}`)
    } finally {
      setBusy(false)
    }
  }

  function onKey(e: KeyboardEvent<HTMLTextAreaElement>) {
    if (e.key === 'Enter' && (e.ctrlKey || e.metaKey)) {
      e.preventDefault()
      trySend(text)
    }
  }

  async function addNote() {
    if (!noteFor?.text.trim()) return
    const now = Date.now()
    const n: Note = { id: newId(), roomId: conv?.roomId, text: noteFor.text.trim(), createdAt: now, updatedAt: now }
    await saveNote(n)
    setNotes([n, ...notes])
    setNoteFor(null)
    setNoteSaved('학습 노트에 저장했어요. 다음 대화부터 사수가 참고해요.')
    setTimeout(() => setNoteSaved(''), 3000)
  }

  if (error && !conv) return <p className="error">{error}</p>
  if (!conv || !settings) return <p className="hint">불러오는 중…</p>

  const last = messages.at(-1)
  const hintsUsed = messages.filter((m) => m.request === 'hint').length

  return (
    <section className="chat">
      <div className="chat-head">
        {room ? (
          <Link to={`/room/${room.id}`} className="crumb">
            <ChevronLeft size={16} aria-hidden /> {room.subject} › <b>{room.unit}</b>
          </Link>
        ) : (
          <span className="crumb muted">빠른 질문 (방 없음)</span>
        )}
        <div className="mode-tabs" role="tablist" aria-label="학습 모드">
          {MODES.map((m) => (
            <button
              key={m.id}
              role="tab"
              aria-selected={conv.mode === m.id}
              className={conv.mode === m.id ? 'tab selected' : 'tab'}
              onClick={() => updateConv({ mode: m.id })}
            >
              {m.label}
            </button>
          ))}
        </div>
        <ModelPicker
          id="chat-model"
          value={model}
          recommended={mode.defaultModel}
          onChange={(v) => updateConv({ model: v })}
          label="이 대화에서 쓸 모델"
        />
      </div>

      <div className="messages" aria-live="polite">
        {messages.length === 0 && (
          <div className="empty">
            <p className="eyebrow">{mode.label}</p>
            <p>{mode.short}</p>
            <p className="hint">Ctrl + Enter로 보내요. 코드 · 로그 속 API 키 · 비밀번호는 보내기 전에 찾아서 알려 줘요.</p>
          </div>
        )}
        {messages.map((m) => (
          <article key={m.id} className={`msg msg-${m.role}`}>
            {m.role === 'user' ? (
              m.request ? (
                <p className="request-chip">{m.request === 'hint' ? '💡 힌트 요청' : '👀 풀이 요청'}</p>
              ) : (
                <pre className="user-text">{m.content}</pre>
              )
            ) : (
              <>
                <Markdown text={m.content} />
                <div className="msg-meta">
                  <span>
                    {m.model && <MultiplierBadge id={m.model} />} {modelInfo(m.model ?? '')?.label ?? m.model}
                    {m.totalTokens ? ` · ${m.totalTokens.toLocaleString()}토큰` : ''}
                  </span>
                  <button
                    className="icon-button"
                    onClick={() => setNoteFor({ messageId: m.id, text: noteDraftFrom(m.content, conv.title) })}
                  >
                    <NotebookPen size={14} aria-hidden /> 노트에 추가
                  </button>
                </div>
                {noteFor?.messageId === m.id && (
                  <div className="note-draft">
                    <label htmlFor={`note-${m.id}`}>학습 노트 (오개념 · 배운 것 · 다시 볼 것)</label>
                    <textarea
                      id={`note-${m.id}`}
                      rows={2}
                      value={noteFor.text}
                      onChange={(e) => setNoteFor({ ...noteFor, text: e.target.value })}
                    />
                    <div className="row">
                      <button className="small" onClick={addNote} disabled={!noteFor.text.trim()}>
                        저장
                      </button>
                      <button className="small secondary" onClick={() => setNoteFor(null)}>
                        취소
                      </button>
                    </div>
                  </div>
                )}
              </>
            )}
          </article>
        ))}

        {busy && (
          <article className="msg msg-assistant thinking">
            <span className="dot" />
            <span className="dot" />
            <span className="dot" />
            <span className="hint">{modelInfo(model)?.label ?? model} 가 생각하는 중…</span>
          </article>
        )}

        {conv.mode === 'socratic' && last?.role === 'assistant' && !busy && (
          <div className="ladder">
            <button className="small secondary" onClick={() => trySend(HINT_TEXT, 'hint')}>
              <Lightbulb size={16} aria-hidden /> 힌트 하나 더{hintsUsed ? ` (지금까지 ${hintsUsed}개)` : ''}
            </button>
            <button
              className="small ghost"
              onClick={() => {
                if (confirm('풀이를 보면 스스로 푸는 연습 기회가 줄어요. 그래도 볼까요?')) trySend(SOLUTION_TEXT, 'solution')
              }}
            >
              <Eye size={16} aria-hidden /> 풀이 보기
            </button>
          </div>
        )}
        {noteSaved && <p className="ok-text">{noteSaved}</p>}
        <div ref={endRef} />
      </div>

      {/* 경고 · 오류 · 입력창을 한 덩어리로 화면 아래에 붙여, 경고가 입력창에 가려지지 않게 한다 */}
      <div className="composer-dock">
      {pending && (
        <div className="secret-warn" role="alert">
          <p>
            <ShieldAlert size={18} aria-hidden /> <b>비밀값으로 보이는 것이 {pending.hits.length}개 있어요.</b>
          </p>
          <ul>
            {pending.hits.map((h) => (
              <li key={h.text}>
                {h.kind}: <code>{preview(h.text)}</code>
              </li>
            ))}
          </ul>
          <p className="hint">밖(Codyssey · AI 회사)으로 나가요. 이미 어딘가 붙여 넣은 키라면 폐기하고 새로 발급하는 게 안전해요.</p>
          <div className="row">
            <button className="small" onClick={() => send(maskSecrets(pending.text, pending.hits), pending.request)}>
              *** 로 가리고 보내기
            </button>
            <button className="small secondary" onClick={() => send(pending.text, pending.request)}>
              그대로 보내기
            </button>
            <button className="small ghost" onClick={() => setPending(null)}>
              취소
            </button>
          </div>
        </div>
      )}

      {error && <p className="error">{error}</p>}

      <form
        className="composer"
        onSubmit={(e) => {
          e.preventDefault()
          trySend(text)
        }}
      >
        <label htmlFor="composer" className="sr-only">
          질문
        </label>
        <textarea
          id="composer"
          rows={text.split('\n').length > 3 ? 8 : 3}
          placeholder={mode.placeholder}
          value={text}
          onChange={(e) => setText(e.target.value)}
          onKeyDown={onKey}
          disabled={busy}
        />
        <div className="composer-foot">
          <span className="hint">
            예상 차감 약 {estimate.toLocaleString()}토큰
            {modelInfo(model)?.hiddenReasoning ? ' · 숨은 추론 모델이라 더 들 수 있어요' : ''}
          </span>
          <button type="submit" className="small" disabled={busy || !text.trim()}>
            <SendHorizonal size={16} aria-hidden /> 보내기
          </button>
        </div>
      </form>
      </div>
    </section>
  )
}
