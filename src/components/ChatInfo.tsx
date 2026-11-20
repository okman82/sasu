import { FolderOpen, Info, ListOrdered, NotebookPen, X } from 'lucide-react'
import { modeInfo } from '../lib/modes'
import { modelInfo } from '../lib/models'
import { pickNotes } from '../lib/prompt'
import type { Conversation, MessageRecord, Note, Room, Settings } from '../lib/types'

const LEVEL_LABEL = { beginner: '입문', junior: '주니어', senior: '경력' } as const

// 넓은 화면 오른쪽 정보 칸: 이 대화 · 질문 목차 · 학습 방 · 사수가 참고하는 노트
export default function ChatInfo({
  conv,
  room,
  messages,
  settings,
  notes,
  model,
  onJump,
  onClose,
}: {
  conv: Conversation
  room?: Room
  messages: MessageRecord[]
  settings: Settings
  notes: Note[]
  model: string
  onJump: (id: string) => void
  onClose: () => void
}) {
  const questions = messages.filter((m) => m.role === 'user')
  const tokens = messages.reduce((n, m) => n + (m.totalTokens ?? 0), 0)
  const used = pickNotes(notes, conv.roomId)
  return (
    <aside className="chat-info" aria-label="대화 정보">
      <div className="chat-info-head">
        <h2>
          <Info size={15} aria-hidden /> 대화 정보
        </h2>
        <button className="icon-button" onClick={onClose} aria-label="대화 정보 닫기" title="닫기">
          <X size={15} aria-hidden />
        </button>
      </div>

      <dl className="info-list">
        <div>
          <dt>방식</dt>
          <dd>{modeInfo(conv.mode).label}</dd>
        </div>
        <div>
          <dt>모델</dt>
          <dd>{modelInfo(model)?.label ?? model}</dd>
        </div>
        <div>
          <dt>설명 수준</dt>
          <dd>{LEVEL_LABEL[settings.level]}</dd>
        </div>
        <div>
          <dt>시작</dt>
          <dd>{new Date(conv.createdAt).toLocaleString('ko-KR', { month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit' })}</dd>
        </div>
        <div>
          <dt>쓴 토큰</dt>
          <dd>{tokens.toLocaleString()}</dd>
        </div>
      </dl>

      <section className="info-section">
        <h3>
          <ListOrdered size={14} aria-hidden /> 질문 목차 <span>{questions.length}</span>
        </h3>
        <ol className="toc">
          {questions.map((q, i) => (
            <li key={q.id}>
              <button type="button" onClick={() => onJump(q.id)} title={q.content.slice(0, 200)}>
                <span className="toc-n">{i + 1}</span>
                <span className="toc-text">{q.request === 'hint' ? '💡 힌트 요청' : q.request === 'solution' ? '👀 풀이 요청' : q.content.split('\n')[0] || '(파일만)'}</span>
              </button>
            </li>
          ))}
        </ol>
      </section>

      {room && (
        <section className="info-section">
          <h3>
            <FolderOpen size={14} aria-hidden /> 학습 방
          </h3>
          <p className="info-text">
            <b>
              {room.subject} › {room.unit}
            </b>
            {room.goal && <span>{room.goal}</span>}
          </p>
        </section>
      )}

      <section className="info-section">
        <h3>
          <NotebookPen size={14} aria-hidden /> 사수가 참고하는 노트 <span>{used.length}</span>
        </h3>
        {used.length === 0 ? (
          <p className="info-text muted">답 아래 "노트에 추가"로 오개념 · 배운 것을 남기면 다음 질문부터 참고해요.</p>
        ) : (
          <ul className="note-mini">
            {used.slice(0, 4).map((n) => (
              <li key={n.id}>{n.text}</li>
            ))}
          </ul>
        )}
      </section>
    </aside>
  )
}
