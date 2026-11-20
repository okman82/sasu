import { useState } from 'react'
import { Bookmark, Check, Copy, NotebookPen, RefreshCw, ThumbsDown, ThumbsUp } from 'lucide-react'
import { modelInfo } from '../lib/models'
import type { MessageRecord } from '../lib/types'

// 답 아래 줄: 모델 · 토큰 | 복사 · 좋아요/아쉬워요 · 저장 · 다시 생성 · 노트에 추가
export default function AnswerActions({
  message: m,
  canRegenerate,
  onRate,
  onStar,
  onRegenerate,
  onNote,
}: {
  message: MessageRecord
  canRegenerate: boolean
  onRate: (r: MessageRecord['rating']) => void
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
        <button className={m.rating === 'up' ? 'icon-button on' : 'icon-button'} onClick={() => onRate(m.rating === 'up' ? undefined : 'up')} aria-label="도움이 됐어요" aria-pressed={m.rating === 'up'} title="도움이 됐어요">
          <ThumbsUp size={14} aria-hidden />
        </button>
        <button className={m.rating === 'down' ? 'icon-button on' : 'icon-button'} onClick={() => onRate(m.rating === 'down' ? undefined : 'down')} aria-label="아쉬워요" aria-pressed={m.rating === 'down'} title="아쉬워요 (다시 생성해 볼 수 있어요)">
          <ThumbsDown size={14} aria-hidden />
        </button>
        <button className={m.starred ? 'icon-button on' : 'icon-button'} onClick={onStar} aria-label={m.starred ? '저장 빼기' : '답 저장'} aria-pressed={!!m.starred} title={m.starred ? '저장 빼기' : '답 저장 (즐겨찾기에 모여요)'}>
          <Bookmark size={14} aria-hidden className={m.starred ? 'filled-accent' : undefined} />
          <span className="msg-action-label">{m.starred ? '저장됨' : '저장'}</span>
        </button>
        {canRegenerate && (
          <button className="icon-button" onClick={onRegenerate} aria-label="다시 생성" title="같은 질문으로 답을 다시 받아요 (토큰을 한 번 더 써요)">
            <RefreshCw size={14} aria-hidden />
            <span className="msg-action-label">다시 생성</span>
          </button>
        )}
        <button className="icon-button" onClick={onNote} title="학습 노트에 추가">
          <NotebookPen size={14} aria-hidden />
          <span className="msg-action-label">노트에 추가</span>
        </button>
      </div>
    </div>
  )
}
