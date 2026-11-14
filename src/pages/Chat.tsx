import { useEffect, useMemo, useRef, useState, type KeyboardEvent } from 'react'
import { useNavigate } from 'react-router-dom'
import { ArrowDownToLine, ArrowUpToLine, ChevronsRight, Eye, Lightbulb, MessageCircle, NotebookPen, Play, ShieldAlert } from 'lucide-react'
import Markdown from '../components/Markdown'
import { MODES, isModeId, modeInfo, starters } from '../lib/modes'
import { AiError, QuotaError, assertUnderLimit, callTutor, resolveModel } from '../lib/ai'
import TopUpNotice from '../components/TopUpNotice'
import TokenPolicy from '../components/TokenPolicy'
import { CHAT_MODELS, estimateCharge, estimateTokens, modelInfo } from '../lib/models'
import { HINT_TEXT, SOLUTION_TEXT, buildMessages, systemPrompt, titleFrom } from '../lib/prompt'
import { findSecrets, maskSecrets, preview, type SecretHit } from '../lib/secrets'
import { getConversation, getRoom, getSettings, listMessages, listNotes, newId, saveConversation, saveMessage, saveNote, touchRoom } from '../lib/db'
import type { Conversation, MessageRecord, ModeId, Note, Room, Settings } from '../lib/types'

type Pending = { text: string; request?: MessageRecord['request']; hits: SecretHit[] }

const BIG_CHARGE = 30_000 // 이만큼 넘게 차감될 질문은 보내기 전에 한 번 묻는다
const MODE_PREF = 'sasu-mode' // 새 대화의 기본 모드 (마지막으로 고른 것)

function lastMode(): ModeId {
  try {
    const v = window.localStorage.getItem(MODE_PREF)
    return isModeId(v) ? v : 'learn'
  } catch {
    return 'learn'
  }
}

// AI 답에서 "오개념 메모:" 줄을 찾아 노트 초안으로 쓴다.
function noteDraftFrom(content: string, fallback: string) {
  const line = content.split('\n').find((l) => /오개념 메모\s*[:：]/.test(l))
  return line ? line.replace(/^.*오개념 메모\s*[:：]\s*/, '').replace(/\*+/g, '').trim() : fallback
}

export default function Chat({
  convId,
  room: pickedRoom,
  onChanged,
  onOpenSidebar,
}: {
  convId?: string
  room?: Room // 새 대화일 때 사이드바에서 고른 학습 방
  onChanged: () => void
  onOpenSidebar?: () => void
}) {
  const navigate = useNavigate()
  const [conv, setConv] = useState<Conversation | null>(null)
  const [saved, setSaved] = useState(false) // 첫 질문을 보내기 전까지는 저장하지 않는다
  const [room, setRoom] = useState<Room | undefined>(undefined)
  const [messages, setMessages] = useState<MessageRecord[]>([])
  const [settings, setSettings] = useState<Settings | null>(null)
  const [notes, setNotes] = useState<Note[]>([])
  const [text, setText] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [quota, setQuota] = useState<QuotaError | null>(null) // 토큰이 모자라 막혔을 때
  const [pending, setPending] = useState<Pending | null>(null)
  const [noteFor, setNoteFor] = useState<{ messageId: string; text: string } | null>(null)
  const [noteSaved, setNoteSaved] = useState('')
  const scrollRef = useRef<HTMLDivElement>(null) // 대화가 스크롤되는 칸
  const msgEls = useRef(new Map<string, HTMLElement>()) // 메시지 id → 화면 요소 (질문으로 돌아가기용)
  const [nav, setNav] = useState({ up: false, down: false })
  const inputRef = useRef<HTMLTextAreaElement>(null)
  const justCreated = useRef<string | null>(null) // 첫 질문 뒤 주소만 바뀐 경우 다시 불러오지 않는다

  const pickedRoomId = pickedRoom?.id
  useEffect(() => {
    if (convId && convId === justCreated.current) return
    let alive = true
    setError('')
    setPending(null)
    ;(async () => {
      const [s, n] = await Promise.all([getSettings(), listNotes()])
      if (!alive) return
      setSettings(s)
      setNotes(n)
      if (!convId) {
        const r = pickedRoomId ? await getRoom(pickedRoomId) : undefined
        if (!alive) return
        setRoom(r)
        setConv({ id: newId(), roomId: r?.id, title: '새 대화', mode: r?.defaultMode ?? lastMode(), createdAt: Date.now(), updatedAt: Date.now() })
        setSaved(false)
        setMessages([])
        justCreated.current = null
        inputRef.current?.focus()
        return
      }
      const c = await getConversation(convId)
      if (!alive) return
      if (!c) {
        setError('대화를 찾을 수 없어요.')
        setConv(null)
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
  }, [convId, pickedRoomId])

  // 마지막 질문 (긴 답이 와도 이 질문을 화면 맨 위에 두고, 답은 그 아래부터 읽게 한다)
  const lastQuestionId = [...messages].reverse().find((m) => m.role === 'user')?.id

  function scrollToMessage(id: string | undefined, smooth = true) {
    const box = scrollRef.current
    const el = id ? msgEls.current.get(id) : undefined
    if (!box || !el) return
    box.scrollTo({ top: Math.max(0, el.offsetTop - 16), behavior: smooth ? 'smooth' : 'auto' })
  }

  function scrollToBottom() {
    const box = scrollRef.current
    box?.scrollTo({ top: box.scrollHeight, behavior: 'smooth' })
  }

  // 질문을 보내거나 답이 오거나 대화를 열면: 마지막 질문을 맨 위로 (예전처럼 맨 아래로 보내지 않는다)
  useEffect(() => {
    if (!lastQuestionId) return
    const id = requestAnimationFrame(() => scrollToMessage(lastQuestionId, messages.length > 2))
    return () => cancelAnimationFrame(id)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [messages.length, busy, lastQuestionId])

  // 스크롤 위치에 따라 "↑ 질문으로" · "↓ 맨 아래" 버튼을 보인다
  function updateNav() {
    const box = scrollRef.current
    if (!box) return
    const q = lastQuestionId ? msgEls.current.get(lastQuestionId) : undefined
    setNav({
      up: !!q && q.offsetTop < box.scrollTop - 40, // 질문이 화면 위로 지나갔다
      down: box.scrollHeight - box.scrollTop - box.clientHeight > 160, // 아래에 더 읽을 것이 있다
    })
  }
  useEffect(updateNav, [messages, busy]) // eslint-disable-line react-hooks/exhaustive-deps

  const model = conv && settings ? resolveModel(conv, settings) : ''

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

  function pickMode(m: ModeId) {
    try {
      window.localStorage.setItem(MODE_PREF, m)
    } catch {
      /* 무시 */
    }
    updateConv({ mode: m })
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
    // 아주 긴 글은 토큰을 한 번에 많이 쓰므로 먼저 확인한다
    if (!request && estimate >= BIG_CHARGE) {
      const share = ((estimate / settings.monthlyLimit) * 100).toFixed(1)
      if (!confirm(`이 질문은 토큰을 약 ${estimate.toLocaleString()}개 써요 (월 한도의 ${share}%).\n그래도 보낼까요?`)) return
    }
    setPending(null)
    setError('')
    setQuota(null)
    setBusy(true)
    // 한도를 이미 다 썼으면 질문을 저장하지도 보내지도 않고 안내만 보여 준다 (글은 입력창에 남는다)
    try {
      await assertUnderLimit()
    } catch (e) {
      setBusy(false)
      if (e instanceof QuotaError) setQuota(e)
      else setError(String(e))
      return
    }
    let c = conv
    if (!saved) {
      c = { ...conv, title: titleFrom(t), createdAt: Date.now() }
      await saveConversation(c)
      setConv(c)
      setSaved(true)
      justCreated.current = c.id
      navigate(`/c/${c.id}`, { replace: true })
    }
    const userMsg: MessageRecord = { id: newId(), conversationId: c.id, role: 'user', content: t, request, createdAt: Date.now() }
    await saveMessage(userMsg)
    const history = [...messages, userMsg]
    setMessages(history)
    if (!request) setText('')
    onChanged()
    try {
      const useModel = resolveModel(c, settings)
      const { content, totalTokens } = await callTutor(useModel, c.mode, buildMessages(c.mode, settings, notes, history, room))
      const reply: MessageRecord = { id: newId(), conversationId: c.id, role: 'assistant', content, model: useModel, totalTokens, createdAt: Date.now() }
      await saveMessage(reply)
      setMessages([...history, reply])
      const next = { ...c, updatedAt: Date.now() }
      await saveConversation(next)
      setConv(next)
      if (c.roomId) await touchRoom(c.roomId)
      onChanged()
    } catch (e) {
      if (e instanceof QuotaError) setQuota(e)
      else setError(e instanceof AiError ? e.message : `문제가 생겼어요: ${e instanceof Error ? e.message : String(e)}`)
    } finally {
      setBusy(false)
    }
  }

  // Enter 보내기, Shift+Enter 줄바꿈 (한글 조합 중 Enter 는 무시)
  function onKey(e: KeyboardEvent<HTMLTextAreaElement>) {
    if (e.key === 'Enter' && !e.shiftKey && !e.nativeEvent.isComposing) {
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
    setNoteSaved('학습 노트에 저장했어요. 다음 질문부터 사수가 참고해요.')
    setTimeout(() => setNoteSaved(''), 3000)
  }

  if (!conv || !settings) {
    return <section className="chat">{error ? <p className="error" style={{ padding: 24 }}>{error}</p> : null}</section>
  }

  const last = messages.at(-1)
  const hintsUsed = messages.filter((m) => m.request === 'hint').length
  const mode = modeInfo(conv.mode)

  return (
    <section className="chat">
      {onOpenSidebar && (
        <button className="icon-button sidebar-open" onClick={onOpenSidebar} aria-label="대화 이력 펼치기">
          <ChevronsRight size={18} aria-hidden />
        </button>
      )}
      {room && (
        <div className="chat-room">
          학습 방 <b>{room.subject} › {room.unit}</b>
        </div>
      )}

      <div className="chat-scroll" aria-live="polite" ref={scrollRef} onScroll={updateNav}>
        {messages.length === 0 ? (
          <div className="empty">
            <span className="empty-icon">
              <MessageCircle size={26} aria-hidden />
            </span>
            <p>무엇이든 물어보세요</p>
            <div className="starters">
              {starters(conv.mode, room?.unit).slice(0, 2).map((s) => (
                <button
                  key={s}
                  className="starter"
                  onClick={() => {
                    setText(s)
                    requestAnimationFrame(() => inputRef.current?.focus())
                  }}
                >
                  {s.split('\n')[0]}
                </button>
              ))}
            </div>
            <TokenPolicy className="token-policy-main" />
          </div>
        ) : (
          <div className="messages">
            {messages.map((m) => (
              <article
                key={m.id}
                className={`msg msg-${m.role}`}
                ref={(el) => {
                  if (el) msgEls.current.set(m.id, el)
                  else msgEls.current.delete(m.id)
                }}
              >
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
                        {modelInfo(m.model ?? '')?.label ?? m.model}
                        {m.totalTokens ? ` · ${m.totalTokens.toLocaleString()}토큰` : ''}
                      </span>
                      <button className="icon-button" onClick={() => setNoteFor({ messageId: m.id, text: noteDraftFrom(m.content, conv.title) })}>
                        <NotebookPen size={13} aria-hidden /> 노트에 추가
                      </button>
                    </div>
                    {noteFor?.messageId === m.id && (
                      <div className="note-draft">
                        <label htmlFor={`note-${m.id}`}>학습 노트 (오개념 · 배운 것 · 다시 볼 것)</label>
                        <textarea id={`note-${m.id}`} rows={2} value={noteFor.text} onChange={(e) => setNoteFor({ ...noteFor, text: e.target.value })} />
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
              <div className="thinking">
                <span className="dot" />
                <span className="dot" />
                <span className="dot" />
                <span>{modelInfo(model)?.label ?? model} 답을 쓰는 중…</span>
              </div>
            )}
            {noteSaved && <p className="ok-text">{noteSaved}</p>}
            {/* 답을 기다리는 동안 질문이 맨 위에 올 수 있게 아래에 빈 자리를 둔다 */}
            {busy && <div className="answer-space" aria-hidden />}
          </div>
        )}
      </div>

      <div className="chat-bottom">
        <div className="chat-bottom-inner">
          {(nav.up || nav.down) && (
            <div className="scroll-nav">
              {nav.up && (
                <button className="small secondary" onClick={() => scrollToMessage(lastQuestionId)}>
                  <ArrowUpToLine size={14} aria-hidden /> 질문으로
                </button>
              )}
              {nav.down && (
                <button className="small secondary" onClick={scrollToBottom}>
                  <ArrowDownToLine size={14} aria-hidden /> 맨 아래
                </button>
              )}
            </div>
          )}
          {conv.mode === 'socratic' && last?.role === 'assistant' && !busy && (
            <div className="ladder">
              <button className="small secondary" onClick={() => trySend(HINT_TEXT, 'hint')}>
                <Lightbulb size={14} aria-hidden /> 힌트 하나 더{hintsUsed ? ` (${hintsUsed})` : ''}
              </button>
              <button
                className="small ghost"
                onClick={() => {
                  if (confirm('풀이를 보면 스스로 푸는 연습 기회가 줄어요. 그래도 볼까요?')) trySend(SOLUTION_TEXT, 'solution')
                }}
              >
                <Eye size={14} aria-hidden /> 풀이 보기
              </button>
            </div>
          )}

          {pending && (
            <div className="secret-warn" role="alert">
              <p>
                <ShieldAlert size={17} aria-hidden /> <b>비밀값으로 보이는 것이 {pending.hits.length}개 있어요.</b>
              </p>
              <ul>
                {pending.hits.map((h) => (
                  <li key={h.text}>
                    {h.kind}: <code>{preview(h.text)}</code>
                  </li>
                ))}
              </ul>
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

          {quota && <TopUpNotice reason={quota.message} detail={quota.detail} />}
          {error && <p className="error">{error}</p>}

          <form
            className="composer"
            onSubmit={(e) => {
              e.preventDefault()
              trySend(text)
            }}
          >
            <div className="composer-top">
              <label htmlFor="composer" className="sr-only">
                질문
              </label>
              <textarea
                id="composer"
                ref={inputRef}
                rows={Math.min(8, Math.max(2, text.split('\n').length))}
                placeholder={messages.length ? '이어서 질문하세요…' : mode.placeholder}
                value={text}
                onChange={(e) => setText(e.target.value)}
                onKeyDown={onKey}
                disabled={busy}
              />
              <span className="char-count">
                {text.length.toLocaleString()}자
              </span>
            </div>
            <div className="composer-bar">
              <label htmlFor="model-select" className="sr-only">
                AI 모델
              </label>
              <select id="model-select" className="model-select" value={model} onChange={(e) => updateConv({ model: e.target.value })} title={modelInfo(model)?.note}>
                {CHAT_MODELS.map((m) => (
                  <option key={m.id} value={m.id}>
                    {m.label} (x{m.multiplier})
                  </option>
                ))}
              </select>
              <label htmlFor="mode-select" className="sr-only">
                학습 모드
              </label>
              <select id="mode-select" value={conv.mode} onChange={(e) => pickMode(e.target.value as ModeId)} title={mode.short}>
                {MODES.map((m) => (
                  <option key={m.id} value={m.id}>
                    {m.label}
                  </option>
                ))}
              </select>
              <button type="submit" className="send" disabled={busy || !text.trim()} aria-label="보내기">
                <Play size={16} aria-hidden fill="currentColor" />
              </button>
            </div>
          </form>
          <p className="composer-hint">
            Enter 전송 · Shift+Enter 줄바꿈 · 예상 차감 약 {estimate.toLocaleString()}토큰
          </p>
        </div>
      </div>
    </section>
  )
}
