import { useEffect, useState } from 'react'
import { BookOpen, KeyRound, LogOut, Trash2 } from 'lucide-react'
import { lock } from '../lib/access'
import { currentKey, keyHint, storedHint } from '../lib/keyring'
import KeySafety from './KeySafety'
import KeyGuide from './KeyGuide'

// 설정 화면: 지금 쓰는 키, 키 바꾸기 · 지우기, 키 안전 안내
export default function KeyPanel() {
  const [stored, setStored] = useState<{ hint: string; savedAt: number } | null>(null)
  const [guide, setGuide] = useState(false)

  useEffect(() => {
    storedHint().then(setStored)
  }, [])

  const key = currentKey()

  return (
    <article className="panel">
      <h2>
        <KeyRound size={18} aria-hidden /> 내 API 키
      </h2>
      <p>
        <code className="key-chip">{key ? keyHint(key) : '없음'}</code>{' '}
        {stored ? (
          <span className="hint">이 기기에 암호화해서 기억 중 · {new Date(stored.savedAt).toLocaleDateString('ko-KR')} 저장</span>
        ) : (
          <span className="hint">이번 화면에서만 기억 중 — 새로고침하거나 새로 열면 다시 넣어요</span>
        )}
      </p>
      <p className="hint">
        기억 위치: <b>{window.location.host}</b> (주소마다 따로 저장돼요) · 사용량은 내 키의 월 한도에서 빠져요.
      </p>
      <div className="row key-actions">
        <button className="small secondary" onClick={() => lock(true, 'change')}>
          <LogOut size={15} aria-hidden /> 다른 키로 바꾸기
        </button>
        <button
          className="small danger"
          onClick={() => {
            if (confirm('이 기기에서 API 키를 지울까요? 학습 기록은 그대로 남아요.')) lock(true, 'logout')
          }}
        >
          <Trash2 size={15} aria-hidden /> 이 기기에서 키 지우기
        </button>
        <button className="small ghost" onClick={() => setGuide(true)}>
          <BookOpen size={15} aria-hidden /> 키 발급 · 확인 방법
        </button>
      </div>
      {guide && <KeyGuide onClose={() => setGuide(false)} />}

      <details className="safety-fold" open>
        <summary>🔐 내 키는 어떻게 지켜지나요?</summary>
        <KeySafety />
      </details>
    </article>
  )
}
