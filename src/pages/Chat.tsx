import { useEffect, useMemo, useRef, useState, type KeyboardEvent } from 'react'
import { useNavigate } from 'react-router-dom'
import { ArrowDownToLine, ArrowUpToLine, Eye, FileText, Lightbulb, PanelRight, Paperclip, Pencil, Play, ShieldAlert, Square, Star, X } from 'lucide-react'
import { DEFAULT_FILE_QUESTION, MAX_FILES, composeContent, formatSize, readAttachment } from '../lib/attachments'
import Markdown from '../components/Markdown'
import { MODES, followUps, isModeId, modeInfo } from '../lib/modes'
import { AiError, QuotaError, assertUnderLimit, resolveModel, streamTutor } from '../lib/ai'
import AnswerActions from '../components/AnswerActions'
import ChatInfo from '../components/ChatInfo'
import Skeleton from '../components/ui/Skeleton'
import TopUpNotice from '../components/TopUpNotice'
import PdfResaveGuide from '../components/PdfResaveGuide'
import { SYNCED } from '../lib/sync'
import type { ResaveHelp } from '../lib/attachments'

interface FileNote {
  text: string
  resave?: ResaveHelp
  diag?: string
}
import Dashboard from '../components/Dashboard'
import { CHAT_MODELS, estimateCharge, estimateTokens, modelInfo } from '../lib/models'
import { useToast } from '../components/ui/Toast'
import { HINT_TEXT, SOLUTION_TEXT, buildMessages, systemPrompt, titleFrom } from '../lib/prompt'
import { findSecrets, maskSecrets, preview, type SecretHit } from '../lib/secrets'
import { CONV_RENAMED, MAX_TITLE, cleanTitle, deleteMessage, getConversation, getRoom, getSettings, listMessages, saveSettings, listNotes, newId, renameConversation, saveConversation, saveMessage, saveNote, starConversation, touchRoom } from '../lib/db'
import type { Attachment, Conversation, Level, MessageRecord, ModeId, Note, Room, Settings } from '../lib/types'

const LEVELS: { id: Level; label: string; title: string }[] = [
  { id: 'beginner', label: '입문', title: '입문 — 용어부터 풀어서' },
  { id: 'junior', label: '주니어', title: '주니어 — 원리 + 실무 이유' },
  { id: 'senior', label: '경력', title: '경력 — 내부 동작 · 트레이드오프' },
]

type Pending = { text: string; request?: MessageRecord['request']; hits: SecretHit[]; files: Attachment[] }

// 대화 기록 → AI 에게 보낼 글 (질문 뒤에 붙인 파일까지)
const forAi = (m: Pick<MessageRecord, 'role' | 'content' | 'attachments'>) => ({ role: m.role, content: composeContent(m.content, m.attachments) })

const BIG_CHARGE = 30_000 // 이만큼 넘게 차감될 질문은 보내기 전에 한 번 묻는다
const MODE_PREF = 'sasu-mode' // 새 대화의 기본 모드 (마지막으로 고른 것)
const INFO_PREF = 'sasu-info' // 넓은 화면 오른쪽 정보 칸 닫아 둠

function readInfoPref() {
  try {
    return window.localStorage.getItem(INFO_PREF) !== 'closed'
  } catch {
    return true
  }
}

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
}: {
  convId?: string
  room?: Room // 새 대화일 때 사이드바에서 고른 학습 방
  onChanged: () => void
}) {
  const navigate = useNavigate()
  const [conv, setConv] = useState<Conversation | null>(null)
  // 대화 이력에서 이름을 바꾸면 열려 있는 대화에도 반영 (안 그러면 다음 저장 때 옛 이름으로 덮어씀)
  useEffect(() => {
    const onRename = (e: Event) => {
      const { id, patch } = (e as CustomEvent<{ id: string; patch: Partial<Conversation> }>).detail
      setConv((prev) => (prev && prev.id === id ? { ...prev, ...patch } : prev))
    }
    window.addEventListener(CONV_RENAMED, onRename)
    return () => window.removeEventListener(CONV_RENAMED, onRename)
  }, [])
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
  const [files, setFiles] = useState<Attachment[]>([]) // 질문창에 붙인 파일 (보내면 비운다)
  const [fileNotes, setFileNotes] = useState<FileNote[]>([]) // 못 붙인 까닭 · 비밀 파일 경고 (PDF 는 다시 저장 방법 · 진단 함께)
  const [dragging, setDragging] = useState(false)
  const [reading, setReading] = useState('') // 문서를 읽는 중이면 그 파일 이름
  const fileInputRef = useRef<HTMLInputElement>(null)
  const scrollRef = useRef<HTMLDivElement>(null) // 대화가 스크롤되는 칸
  const msgEls = useRef(new Map<string, HTMLElement>()) // 메시지 id → 화면 요소 (질문으로 돌아가기용)
  const [nav, setNav] = useState({ up: false, down: false })
  const inputRef = useRef<HTMLTextAreaElement>(null)
  const justCreated = useRef<string | null>(null) // 첫 질문 뒤 주소만 바뀐 경우 다시 불러오지 않는다
  const [streamText, setStreamText] = useState('') // 스트리밍으로 받고 있는 답
  const abortRef = useRef<AbortController | null>(null) // "중지" 버튼
  const [titleDraft, setTitleDraft] = useState<string | null>(null) // 위쪽 제목 바꾸는 중
  const toast = useToast()
  const [infoOpen, setInfoOpen] = useState(readInfoPref)
  function toggleInfo() {
    const next = !infoOpen
    setInfoOpen(next)
    try {
      if (next) window.localStorage.removeItem(INFO_PREF)
      else window.localStorage.setItem(INFO_PREF, 'closed')
    } catch {
      /* 무시 */
    }
  }
  // 답을 받는 중 Esc → 중지 (창 · 메뉴가 열려 있으면 그쪽이 먼저)
  useEffect(() => {
    if (!busy) return
    const onKey = (e: globalThis.KeyboardEvent) => {
      if (e.key === 'Escape' && !e.defaultPrevented && !document.body.classList.contains('modal-open')) abortRef.current?.abort()
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [busy])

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

  // v2 동기화: 다른 기기에서 이 대화가 바뀌어 받아 왔으면 다시 읽는다 (답을 기다리는 중에는 건드리지 않는다)
  const busyRef = useRef(false)
  const openConvRef = useRef<string | undefined>(undefined)
  useEffect(() => {
    busyRef.current = busy
  }, [busy])
  useEffect(() => {
    openConvRef.current = saved ? conv?.id : undefined
  }, [conv?.id, saved])
  useEffect(() => {
    const onSynced = async (e: Event) => {
      const id = openConvRef.current
      const changed = (e as CustomEvent<{ conversations: string[] }>).detail?.conversations ?? []
      if (!id || busyRef.current || !changed.includes(id)) return
      const c = await getConversation(id)
      if (!c) return setError('다른 기기에서 지운 대화예요.')
      setConv(c)
      setMessages(await listMessages(id))
    }
    window.addEventListener(SYNCED, onSynced)
    return () => window.removeEventListener(SYNCED, onSynced)
  }, [])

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
    const hist = messages.slice(-16).reduce((s, m) => s + estimateTokens(forAi(m).content.slice(0, 1500)), 0)
    return estimateCharge(model, sys + hist + estimateTokens(composeContent(text, files)))
  }, [conv, settings, notes, room, messages, text, files, model])

  // 파일 붙이기 (📎 · 끌어다 놓기 · 붙여넣기 공통)
  async function addFiles(list: FileList | File[]) {
    const incoming = Array.from(list)
    if (!incoming.length) return
    const notes: FileNote[] = []
    const added: Attachment[] = []
    for (const f of incoming) {
      if (files.length + added.length >= MAX_FILES) {
        notes.push({ text: `파일은 한 번에 ${MAX_FILES}개까지 붙일 수 있어요.` })
        break
      }
      setReading(f.name)
      const r = await readAttachment(f)
      if (!r.ok) notes.push({ text: `${r.name}: ${r.reason}`, resave: r.resave, diag: r.diag })
      else {
        added.push(r.attachment)
        if (r.sensitive) notes.push({ text: `⚠️ ${r.attachment.name}: 비밀값이 든 파일 같아요 (.env · 키 파일 등). 보내기 전에 한 번 더 확인해요.` })
      }
    }
    setReading('')
    setFiles((prev) => [...prev, ...added])
    setFileNotes(notes)
  }

  async function updateConv(patch: Partial<Conversation>) {
    if (!conv) return
    const next = { ...conv, ...patch }
    setConv(next)
    if (saved) await saveConversation(next)
  }

  // 입력창에 채우고 끝으로 커서 (대시보드 카드 · 이어서 묻기 공통)
  function fill(t: string) {
    setText(t)
    requestAnimationFrame(() => {
      const el = inputRef.current
      if (!el) return
      el.focus()
      el.setSelectionRange(t.length, t.length)
    })
  }

  // 설명 수준 바꾸기: 설정에 저장되고 다음 질문부터 적용된다
  async function pickLevel(level: Level) {
    if (!settings || settings.level === level) return
    const next = { ...settings, level }
    setSettings(next)
    await saveSettings(next)
    toast(`설명 수준을 "${LEVELS.find((l) => l.id === level)?.label}"(으)로 바꿨어요. 다음 질문부터 적용돼요.`, 'info')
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
    const atts = request ? [] : files
    const t = raw.trim() || (atts.length ? DEFAULT_FILE_QUESTION : '')
    if (!t || busy || !conv) return
    // 질문과 붙인 파일 내용을 함께 비밀값 검사한다
    const hits = request ? [] : findSecrets(composeContent(t, atts))
    if (hits.length) {
      setPending({ text: t, request, hits, files: atts })
      return
    }
    void send(t, request, atts)
  }

  async function send(t: string, request?: MessageRecord['request'], atts: Attachment[] = []) {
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
      c = { ...conv, title: t === DEFAULT_FILE_QUESTION && atts[0] ? `📎 ${atts[0].name}` : titleFrom(t), createdAt: Date.now() }
      await saveConversation(c)
      setConv(c)
      setSaved(true)
      justCreated.current = c.id
      navigate(`/c/${c.id}`, { replace: true })
    }
    const userMsg: MessageRecord = {
      id: newId(),
      conversationId: c.id,
      role: 'user',
      content: t,
      request,
      ...(atts.length ? { attachments: atts } : {}),
      createdAt: Date.now(),
    }
    await saveMessage(userMsg)
    const history = [...messages, userMsg]
    setMessages(history)
    if (!request) {
      setText('')
      setFiles([])
      setFileNotes([])
    }
    onChanged()
    await ask(c, history)
  }

  // AI 에게 묻고 답을 스트리밍으로 받는다 (보내기 · 다시 생성 공통). 그 사이 다른 대화로 옮겨 가도 답은 원래 대화에 저장된다
  async function ask(c: Conversation, history: MessageRecord[]) {
    if (!settings) return
    const ctrl = new AbortController()
    abortRef.current = ctrl
    const here = () => openConvRef.current === c.id
    setBusy(true)
    setStreamText('')
    try {
      const useModel = resolveModel(c, settings)
      const msgs = buildMessages(c.mode, settings, notes, history.map(forAi), room)
      const estimatePrompt = msgs.reduce((n, m) => n + estimateTokens(m.content), 0)
      const { content, totalTokens } = await streamTutor(useModel, c.mode, msgs, {
        signal: ctrl.signal,
        estimatePrompt,
        onDelta: (t) => here() && setStreamText(t),
      })
      const reply: MessageRecord = { id: newId(), conversationId: c.id, role: 'assistant', content, model: useModel, totalTokens, createdAt: Date.now() }
      await saveMessage(reply)
      if (here()) setMessages([...history, reply])
      const latest = await getConversation(c.id) // 답을 기다리는 동안 이름 · 별표를 바꿨을 수 있다
      const next = { ...c, title: latest?.title ?? c.title, starred: latest?.starred, updatedAt: Date.now() }
      await saveConversation(next)
      if (here()) setConv(next)
      if (c.roomId) await touchRoom(c.roomId)
      onChanged()
    } catch (e) {
      if (!here()) return
      if (e instanceof QuotaError) setQuota(e)
      else setError(e instanceof AiError ? e.message : `문제가 생겼어요: ${e instanceof Error ? e.message : String(e)}`)
    } finally {
      abortRef.current = null
      setStreamText('')
      setBusy(false)
    }
  }

  // 마지막 답을 지우고 같은 질문으로 다시 받는다
  async function regenerate(m: MessageRecord) {
    if (!conv || busy) return
    const i = messages.findIndex((x) => x.id === m.id)
    if (i !== messages.length - 1) return
    const history = messages.slice(0, i)
    setError('')
    setQuota(null)
    try {
      await assertUnderLimit()
    } catch (e) {
      if (e instanceof QuotaError) setQuota(e)
      return
    }
    await deleteMessage(m.id)
    setMessages(history)
    await ask(conv, history)
  }

  async function patchMessage(m: MessageRecord, patch: Partial<Pick<MessageRecord, 'rating' | 'starred'>>) {
    const next = { ...m, ...patch }
    if (!next.rating) delete next.rating
    if (!next.starred) delete next.starred
    await saveMessage(next)
    setMessages((list) => list.map((x) => (x.id === m.id ? next : x)))
    if ('starred' in patch) toast(patch.starred ? '답을 저장했어요. 즐겨찾기에서 다시 볼 수 있어요.' : '저장을 뺐어요.', patch.starred ? 'success' : 'info')
    if (patch.rating === 'down') toast('아쉬웠군요. "다시 생성"으로 다른 답을 받거나, 무엇이 부족한지 이어서 물어보세요.', 'info')
  }

  async function toggleStar() {
    if (!conv || !saved) return
    const next = await starConversation(conv.id, !conv.starred)
    if (next) setConv(next)
    onChanged()
  }

  async function finishTitle() {
    if (!conv || titleDraft === null) return
    const t = cleanTitle(titleDraft)
    setTitleDraft(null)
    if (t && t !== conv.title) {
      await renameConversation(conv.id, t)
      onChanged()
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
    return (
      <section className="chat">
        {error ? (
          <p className="error" style={{ padding: 24 }}>
            {error}
          </p>
        ) : (
          <div className="chat-loading" aria-busy="true" aria-label="대화를 불러오는 중">
            <Skeleton lines={2} height={16} />
            <Skeleton lines={4} />
          </div>
        )}
      </section>
    )
  }

  const last = messages.at(-1)
  const hintsUsed = messages.filter((m) => m.request === 'hint').length
  const mode = modeInfo(conv.mode)

  const showInfo = infoOpen && messages.length > 0
  return (
    <div className={showInfo ? 'chat-frame with-info' : 'chat-frame'}>
    <section
      className={dragging ? 'chat dragging' : 'chat'}
      onDragOver={(e) => {
        if (!e.dataTransfer.types.includes('Files')) return
        e.preventDefault()
        if (!dragging) setDragging(true)
      }}
      onDragLeave={(e) => {
        if (e.currentTarget === e.target || !e.currentTarget.contains(e.relatedTarget as Node)) setDragging(false)
      }}
      onDrop={(e) => {
        if (!e.dataTransfer.files.length) return
        e.preventDefault()
        setDragging(false)
        void addFiles(e.dataTransfer.files)
      }}
    >
      {dragging && <div className="drop-overlay">여기에 놓으면 첨부돼요 (코드 · 텍스트 · PDF · Word · Excel)</div>}
      {messages.length > 0 && (
        <header className="chat-head">
          {titleDraft !== null ? (
            <form
              className="chat-title-form"
              onSubmit={(e) => {
                e.preventDefault()
                void finishTitle()
              }}
            >
              <label htmlFor="chat-title" className="sr-only">
                대화 이름
              </label>
              <input
                id="chat-title"
                value={titleDraft}
                maxLength={MAX_TITLE}
                autoFocus
                onFocus={(e) => e.currentTarget.select()}
                onChange={(e) => setTitleDraft(e.target.value)}
                onBlur={() => void finishTitle()}
                onKeyDown={(e) => {
                  if (e.key === 'Escape') {
                    e.preventDefault()
                    setTitleDraft(null)
                  }
                }}
              />
            </form>
          ) : (
            <h1 className="chat-title" title={conv.title}>
              {conv.title}
            </h1>
          )}
          <div className="chat-head-meta">
            {room && (
              <span className="chat-room-chip" title="학습 방">
                {room.subject} › {room.unit}
              </span>
            )}
            <span className="chat-mode-chip">{mode.label}</span>
          </div>
          {saved && (
            <div className="chat-head-tools">
              <button className={infoOpen ? 'icon-button info-toggle on' : 'icon-button info-toggle'} onClick={toggleInfo} aria-pressed={infoOpen} aria-label="대화 정보 칸" title="대화 정보 · 질문 목차">
                <PanelRight size={16} aria-hidden />
              </button>
              <button className="icon-button" onClick={() => setTitleDraft(conv.title)} aria-label="대화 이름 바꾸기" title="이름 바꾸기">
                <Pencil size={15} aria-hidden />
              </button>
              <button className={conv.starred ? 'icon-button on' : 'icon-button'} onClick={toggleStar} aria-pressed={!!conv.starred} aria-label={conv.starred ? '즐겨찾기 빼기' : '즐겨찾기'} title={conv.starred ? '즐겨찾기 빼기' : '즐겨찾기'}>
                <Star size={16} aria-hidden className={conv.starred ? 'filled' : undefined} />
              </button>
            </div>
          )}
        </header>
      )}

      <div className="chat-scroll" aria-live={busy ? 'off' : 'polite'} ref={scrollRef} onScroll={updateNav}>
        {messages.length === 0 ? (
          <Dashboard
            mode={conv.mode}
            room={room}
            settings={settings}
            notes={notes}
            onMode={pickMode}
            onPick={fill}
          />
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
                    <>
                      <pre className="user-text">{m.content}</pre>
                      {m.attachments?.length ? (
                        <div className="msg-files">
                          {m.attachments.map((a, i) => (
                            <details key={`${a.name}-${i}`} className="msg-file">
                              <summary>
                                <FileText size={14} aria-hidden /> {a.name} <span>· {formatSize(a.size)}{a.detail ? ` · ${a.detail}` : ''}</span>
                              </summary>
                              <pre className="file-view">{a.text}</pre>
                            </details>
                          ))}
                        </div>
                      ) : null}
                    </>
                  )
                ) : (
                  <>
                    <Markdown text={m.content} />
                    <AnswerActions
                      message={m}
                      canRegenerate={!busy && m.id === last?.id}
                      onRate={(rating) => void patchMessage(m, { rating })}
                      onStar={() => void patchMessage(m, { starred: !m.starred })}
                      onRegenerate={() => void regenerate(m)}
                      onNote={() => setNoteFor({ messageId: m.id, text: noteDraftFrom(m.content, conv.title) })}
                    />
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
            {busy && streamText && (
              <article className="msg msg-assistant streaming" aria-busy="true">
                <Markdown text={streamText} />
                <span className="stream-caret" aria-hidden />
              </article>
            )}
            {busy && !streamText && (
              <div className="thinking" role="status">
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
          {messages.length > 0 && (nav.up || nav.down) && (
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
          {last?.role === 'assistant' && !busy && !text.trim() && (
            <div className="follow-ups" role="group" aria-label="이어서 물어보기">
              {followUps(conv.mode).map((f) => (
                <button key={f} type="button" className="chip" onClick={() => fill(f)}>
                  {f.split('\n')[0]}
                </button>
              ))}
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
                <button className="small" onClick={() =>
                    send(
                      maskSecrets(pending.text, pending.hits),
                      pending.request,
                      pending.files.map((a) => ({ ...a, text: maskSecrets(a.text, pending.hits) })),
                    )
                  }
                >
                  *** 로 가리고 보내기
                </button>
                <button className="small secondary" onClick={() => send(pending.text, pending.request, pending.files)}>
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
          {fileNotes.length > 0 && (
            <ul className="file-notes" role="alert">
              {fileNotes.map((n, i) => (
                <li key={`${i}-${n.text}`}>
                  {n.text}
                  {n.resave && <PdfResaveGuide help={n.resave} />}
                  {n.diag && <span className="file-diag">진단: {n.diag}</span>}
                </li>
              ))}
            </ul>
          )}

          <form
            className="composer"
            onSubmit={(e) => {
              e.preventDefault()
              trySend(text)
            }}
          >
            {(files.length > 0 || reading) && (
              <div className="file-chips">
                {reading && <span className="file-chip reading">{reading} 읽는 중…</span>}
                {files.map((a, i) => (
                  <span key={`${a.name}-${i}`} className="file-chip" title={a.name}>
                    <FileText size={14} aria-hidden />
                    <b>{a.name}</b>
                    <span>
                      {formatSize(a.size)}{a.detail ? ` · ${a.detail}` : ''} · 약 {estimateTokens(a.text).toLocaleString()}토큰
                    </span>
                    <button type="button" className="icon-button" onClick={() => setFiles(files.filter((_, j) => j !== i))} aria-label={`${a.name} 빼기`}>
                      <X size={13} aria-hidden />
                    </button>
                  </span>
                ))}
              </div>
            )}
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
                onPaste={(e) => {
                  // 파일을 붙여넣으면 첨부로 (글자 붙여넣기는 그대로)
                  if (e.clipboardData.files.length) {
                    e.preventDefault()
                    void addFiles(e.clipboardData.files)
                  }
                }}
              />
              <span className="char-count">
                {text.length.toLocaleString()}자
              </span>
            </div>
            <div className="composer-bar">
              <button type="button" className="icon-button attach-button" onClick={() => fileInputRef.current?.click()} disabled={busy} title="파일 첨부 (코드 · 텍스트 · PDF · Word · Excel)">
                <Paperclip size={18} aria-hidden />
                <span className="sr-only">파일 첨부</span>
              </button>
              <input
                ref={fileInputRef}
                type="file"
                multiple
                hidden
                onChange={(e) => {
                  if (e.target.files) void addFiles(e.target.files)
                  e.target.value = '' // 같은 파일을 다시 고를 수 있게
                }}
              />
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
              <label htmlFor="level-select" className="sr-only">
                설명 수준
              </label>
              <select id="level-select" className="level-select" value={settings.level} onChange={(e) => void pickLevel(e.target.value as Level)} title={LEVELS.find((l) => l.id === settings.level)?.title}>
                {LEVELS.map((l) => (
                  <option key={l.id} value={l.id} title={l.title}>
                    {l.label}
                  </option>
                ))}
              </select>
              {busy ? (
                <button type="button" className="send stop" onClick={() => abortRef.current?.abort()} aria-label="답 받기 중지" title="중지 (받은 데까지 남겨요)">
                  <Square size={14} aria-hidden fill="currentColor" />
                </button>
              ) : (
                <button type="submit" className="send" disabled={!text.trim() && !files.length} aria-label="보내기">
                  <Play size={16} aria-hidden fill="currentColor" />
                </button>
              )}
            </div>
          </form>
          <p className="composer-hint">
            {busy ? 'Esc 또는 ■ 로 중지 · 받은 데까지 남아요' : <>Enter 전송 · Shift+Enter 줄바꿈 · 예상 차감 약 {estimate.toLocaleString()}토큰</>}
          </p>
        </div>
      </div>
    </section>
    {showInfo && <ChatInfo conv={conv} room={room} messages={messages} settings={settings} notes={notes} model={model} onJump={(id) => scrollToMessage(id)} onClose={toggleInfo} />}
    </div>
  )
}
