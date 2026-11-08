import { useState } from 'react'
import { TriangleAlert, X } from 'lucide-react'
import { lastSave } from '../lib/keyring'

// "이 기기에 기억하기"를 켰는데 브라우저가 저장을 막아 기억하지 못했을 때 알린다
export default function RememberWarning() {
  const [hidden, setHidden] = useState(false)
  if (lastSave !== 'memory-only' || hidden) return null
  return (
    <div className="usage-alert" role="alert">
      <TriangleAlert size={15} aria-hidden />
      이 브라우저가 저장을 막아서 키를 <b>기억하지 못했어요</b>. 창을 닫거나 새로고침하면 다시 넣어야 해요. (시크릿 창 · 사이트 데이터 차단 설정을 확인해 주세요)
      <button className="icon-button" onClick={() => setHidden(true)} aria-label="알림 닫기">
        <X size={14} aria-hidden />
      </button>
    </div>
  )
}
