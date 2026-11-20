import { useState } from 'react'
import { Bookmark, Check, Copy, NotebookPen, RefreshCw } from 'lucide-react'
import { modelInfo } from '../lib/models'
import type { MessageRecord } from '../lib/types'

// 답 아래 줄: 모델 · 토큰 | 복사 · 저장(즐겨찾기) · 다시 생성 · 노트에 추가(사수가 참고)
export default function AnswerActions({
  message: m,
  canRegenerate,
  onStar,
  onRegenerate,
  onNote,
}: {
  message: MessageRecord
  canRegenerate: boolean
  onStar: () => void
  onRegenerate: () => void
  onNote: () => void
}) {
  const [copied, setCopied] = useState(false)
  async function copy() {
    try {
      await navigator.clipboard.writeText(m.content)
      setCopied(true)
      setTimeout(() => setCopied(false), 1500)
    } catch {
      /* 복사가 막힌 브라우저 */
    }
  }
  return (
    <div className="msg-meta">
      <span className="msg-model">
        {modelInfo(m.model ?? '')?.label ?? m.model}
        {m.totalTokens ? ` · ${m.totalTokens.toLocaleString()}토큰` : ''}
      </span>
      <div className="msg-actions" role="group" aria-label="답 도구">
        <button className="icon-button" onClick={copy} aria-label="답 복사" title="답 복사 (마크다운)">
          {copied ? <Check size={14} aria-hidden /> : <Copy size={14} aria-hidden />}
          <span className="msg-action-label">{copied ? '복사됨' : '복사'}</span>
        </button>
        <button className={m.starred ? 'icon-button on' : 'icon-button'} onClick={onStar} aria-label={m.starred ? '저장 빼기' : '답 저장'} aria-pressed={!!m.starred} title={m.starred ? '저장 빼기' : '답 저장 — 나중에 다시 읽기 (즐겨찾기 → 저장한 답)'}>
          <Bookmark size={14} aria-hidden className={m.starred ? 'filled-accent' : undefined} />
          <span className="msg-action-label">{m.starred ? '저장됨' : '저장'}</span>
        </button>
        {canRegenerate && (
          <button className="icon-button" onClick={onRegenerate} aria-label="다시 생성" title="같은 질문으로 답을 다시 받아요 (토큰을 한 번 더 써요)">
            <RefreshCw size={14} aria-hidden />
            <span className="msg-action-label">다시 생성</span>
          </button>
        )}
        <button className="icon-button" onClick={onNote} aria-label="학습 노트에 추가" title="학습 노트에 추가 — 짧게 적어 두면 다음 질문부터 사수가 참고해요">
          <NotebookPen size={14} aria-hidden />
          <span className="msg-action-label">노트에 추가</span>
        </button>
      </div>
    </div>
  )
}
