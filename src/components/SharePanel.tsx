import { useMemo, useState } from 'react'
import { Check, Copy, QrCode, Share2 } from 'lucide-react'
import { SHARE_TEXT, SHARE_TITLE, SHARE_URL, qrSvgPath } from '../lib/share'

function copyFallback(text: string) {
  const area = document.createElement('textarea')
  area.value = text
  area.setAttribute('readonly', '')
  area.style.position = 'fixed'
  area.style.opacity = '0'
  document.body.appendChild(area)
  area.select()
  let ok = false
  try {
    ok = document.execCommand('copy')
  } catch {
    ok = false
  }
  area.remove()
  return ok
}

// 설정 → 사수 공유하기: 휴대폰 공유 창 · 링크 복사 · QR 코드
export default function SharePanel() {
  const [copied, setCopied] = useState(false)
  const [showQr, setShowQr] = useState(false)
  const [error, setError] = useState('')
  const canShare = typeof navigator !== 'undefined' && typeof navigator.share === 'function'
  const qr = useMemo(() => (showQr ? qrSvgPath(SHARE_URL) : null), [showQr])

  async function share() {
    setError('')
    try {
      await navigator.share({ title: SHARE_TITLE, text: SHARE_TEXT, url: SHARE_URL })
    } catch (e) {
      if ((e as Error)?.name !== 'AbortError') setError('공유 창을 열지 못했어요. 링크 복사를 써 주세요.')
    }
  }

  async function copy() {
    setError('')
    const text = `${SHARE_TEXT}\n${SHARE_URL}`
    let ok = false
    try {
      await navigator.clipboard.writeText(text)
      ok = true
    } catch {
      ok = copyFallback(text) // 클립보드 권한이 막힌 브라우저용
    }
    if (ok) {
      setCopied(true)
      setTimeout(() => setCopied(false), 2000)
    } else setError('복사하지 못했어요. 주소를 길게 눌러 직접 복사해 주세요.')
  }

  return (
    <article className="panel share-panel">
      <h2>
        <Share2 size={17} aria-hidden /> 사수 공유하기
      </h2>
      <p className="sub">
        코디세이 동료에게 사수를 알려 주세요. 받는 사람도 <b>자기 Codyssey API 키</b>로 써요 — 내 키 · 대화 · 노트는 함께 가지 않아요.
      </p>
      <div className="share-url">
        <input readOnly value={SHARE_URL} aria-label="사수 주소" onFocus={(e) => e.currentTarget.select()} />
      </div>
      <div className="share-actions">
        {canShare && (
          <button type="button" className="small" onClick={share}>
            <Share2 size={16} aria-hidden /> 공유하기
          </button>
        )}
        <button type="button" className={canShare ? 'small secondary' : 'small'} onClick={copy}>
          {copied ? <Check size={16} aria-hidden /> : <Copy size={16} aria-hidden />} {copied ? '복사했어요' : '링크 복사'}
        </button>
        <button type="button" className="small secondary" onClick={() => setShowQr(!showQr)} aria-expanded={showQr}>
          <QrCode size={16} aria-hidden /> {showQr ? 'QR 닫기' : 'QR 코드'}
        </button>
      </div>
      {error && <p className="share-error" role="alert">{error}</p>}
      {qr && (
        <figure className="share-qr">
          <svg viewBox={`-2 -2 ${qr.size + 4} ${qr.size + 4}`} role="img" aria-label={`${SHARE_URL} QR 코드`}>
            <rect x="-2" y="-2" width={qr.size + 4} height={qr.size + 4} fill="#fff" />
            <path d={qr.d} fill="#1f2933" shapeRendering="crispEdges" />
          </svg>
          <figcaption>휴대폰 카메라로 비추면 사수가 열려요</figcaption>
        </figure>
      )}
    </article>
  )
}
