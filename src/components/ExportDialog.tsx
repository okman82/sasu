import { createPortal } from 'react-dom'
import { useEffect, useState } from 'react'
import { Download, Sparkles, X } from 'lucide-react'
import Markdown from './Markdown'
import ModelPicker from './ModelPicker'
import { AiError, QuotaError, callTutor } from '../lib/ai'
import TopUpNotice from './TopUpNotice'
import { estimateCharge, estimateTokens } from '../lib/models'
import { loadRoomDump, saveRoom } from '../lib/db'
import { downloadText, fileName, roomMarkdown, summaryMessages } from '../lib/exportMd'
import type { Room } from '../lib/types'

// 학습 방 → README.md 내려받기 (사이드바 "README.md" 를 눌렀을 때만 뜨는 창)
export default function ExportDialog({ room: initial, onClose, onSaved }: { room: Room; onClose: () => void; onSaved: () => void }) {
  const [room, setRoom] = useState(initial)
  const [model, setModel] = useState('gpt-5.4-mini')
  const [estimate, setEstimate] = useState(0)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [quota, setQuota] = useState<QuotaError | null>(null)

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && onClose()
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [onClose])

  useEffect(() => {
    let alive = true
    loadRoomDump(room.id).then((dump) => {
      if (!alive || !dump) return
      const { messages } = summaryMessages(dump)
      setEstimate(estimateCharge(model, estimateTokens(messages.map((m) => m.content).join('\n'))) + 1500)
    })
    return () => {
      alive = false
    }
  }, [room.id, model])

  async function downloadRaw() {
    const dump = await loadRoomDump(room.id)
    if (dump) downloadText(fileName(dump.room), roomMarkdown(dump))
  }

  async function makeSummary() {
    const dump = await loadRoomDump(room.id)
    if (!dump?.conversations.length) return
    setBusy(true)
    setError('')
    setQuota(null)
    try {
      const { content } = await callTutor(model, 'summary', summaryMessages(dump).messages, 5000)
      const next = { ...dump.room, summary: { content, model, at: Date.now() } }
      await saveRoom(next)
      setRoom(next)
      onSaved()
    } catch (e) {
      if (e instanceof QuotaError) setQuota(e)
      else setError(e instanceof AiError ? e.message : String(e))
    } finally {
      setBusy(false)
    }
  }

  function downloadSummary() {
    if (!room.summary) return
    const footer = `\n\n---\n> 사수(SASU)가 이 방의 대화를 바탕으로 정리 · ${new Date(room.summary.at).toLocaleString('ko-KR')}\n`
    downloadText(fileName(room).replace(/_README\.md$/, '_정리_README.md'), room.summary.content.trimEnd() + footer)
  }

  // 창은 화면 맨 위(body)에 그린다: 첫 화면 · 사이드바처럼 폭이 좁은 곳 안에서도 가운데에 뜨게
  return createPortal(
    <div className="modal-backdrop" onClick={(e) => e.target === e.currentTarget && onClose()}>
      <div className="modal" role="dialog" aria-modal="true" aria-labelledby="export-title">
        <div className="modal-head">
          <h2 id="export-title">README.md 내려받기 · {room.unit}</h2>
          <button className="icon-button" onClick={onClose} aria-label="닫기">
            <X size={18} aria-hidden />
          </button>
        </div>
        <div className="modal-body">
          <div className="export-option">
            <b>기록 그대로</b>
            <p className="hint">목차 · 학습 노트 · 모든 대화를 그대로 담아요. 토큰을 쓰지 않아요.</p>
            <button className="small" onClick={downloadRaw}>
              <Download size={15} aria-hidden /> 내려받기
            </button>
          </div>

          <div className="export-option">
            <b>AI 정리본</b>
            <p className="hint">대화를 공부 노트로 정리해요: 핵심 개념 · 명령어 모음 · 헷갈렸던 것 · 확인 문제.</p>
            <ModelPicker id="summary-model" label="정리에 쓸 모델" value={model} onChange={setModel} />
            <div className="row">
              <button className="small" onClick={makeSummary} disabled={busy}>
                <Sparkles size={15} aria-hidden /> {busy ? '정리하는 중…' : room.summary ? '다시 정리하기' : '정리하기'}
              </button>
              {room.summary && (
                <button className="small secondary" onClick={downloadSummary}>
                  <Download size={15} aria-hidden /> 정리본 내려받기
                </button>
              )}
            </div>
            <p className="hint">
              예상 차감 약 {estimate.toLocaleString()}토큰
              {room.summary && ` · 마지막 정리 ${new Date(room.summary.at).toLocaleString('ko-KR')}`}
            </p>
            {error && <p className="error">{error}</p>}
            {quota && <TopUpNotice reason={quota.message} detail={quota.detail} />}
          </div>

          {room.summary && (
            <details className="summary-preview">
              <summary>정리본 미리 보기</summary>
              <Markdown text={room.summary.content} />
            </details>
          )}
        </div>
      </div>
    </div>,
    document.body,
  )
}
