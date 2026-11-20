import { useEffect, useState } from 'react'
import { CloudUpload } from 'lucide-react'
import { currentMe } from '../lib/account'
import { SYNC_STATE, disableSync, enableSync, startAutoSync, syncConsent } from '../lib/sync'

// v2: 디스코드로 로그인한 사람에게 이 기기에서 한 번 묻는다 → "기록 올리고 맞추기" / "이 기기만 쓰기".
// 켜져 있으면 앱이 열려 있는 동안 자동으로 맞춘다.
export default function SyncBar() {
  const [consent, setConsent] = useState(syncConsent)
  const [busy, setBusy] = useState(false)

  // 설정에서 켜고 끈 것도 따라간다
  useEffect(() => {
    const onState = () => setConsent(syncConsent())
    window.addEventListener(SYNC_STATE, onState)
    return () => window.removeEventListener(SYNC_STATE, onState)
  }, [])

  useEffect(() => {
    if (consent === 'on') return startAutoSync()
  }, [consent])

  const me = currentMe()
  if (!me.enabled || !me.user || consent !== null) return null

  return (
    <div className="sync-ask" role="region" aria-label="기록 동기화">
      <CloudUpload size={20} aria-hidden />
      <div className="sync-ask-text">
        <b>다른 기기와 학습 기록을 맞출까요?</b>
        <p>
          이 기기의 대화 · 노트 · 학습 방 · 설정을 사수 서버에 <b>암호화</b>해 올리고, 디스코드로 로그인한 다른 기기와 자동으로 맞춰요. 사람당 20MB까지 ·
          설정에서 언제든 끌 수 있어요.
        </p>
      </div>
      <div className="sync-ask-actions">
        <button
          type="button"
          className="small"
          disabled={busy}
          onClick={async () => {
            setBusy(true)
            await enableSync(true)
            setConsent('on')
            setBusy(false)
          }}
        >
          {busy ? '준비 중…' : '기록 올리고 맞추기'}
        </button>
        <button
          type="button"
          className="small secondary"
          disabled={busy}
          onClick={async () => {
            await disableSync()
            setConsent('off')
          }}
        >
          이 기기만 쓰기
        </button>
      </div>
    </div>
  )
}
