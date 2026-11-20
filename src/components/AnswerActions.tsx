import { useState } from 'react'
import { Check, Copy, NotebookPen } from 'lucide-react'
import { modelInfo } from '../lib/models'
import type { MessageRecord } from '../lib/types'

// 답 아래 줄: 모델 · 토큰 | 복사 · 노트에 추가(사수가 다음 질문부터 참고)
export default function AnswerActions({ message: m, onNote }: { message: MessageRecord; onNote: () => void }) {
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
        <button className="icon-button" onClick={onNote} aria-label="학습 노트에 추가" title="학습 노트에 추가 — 짧게 적어 두면 다음 질문부터 사수가 참고해요">
          <NotebookPen size={14} aria-hidden />
          <span className="msg-action-label">노트에 추가</span>
        </button>
      </div>
    </div>
  )
}
