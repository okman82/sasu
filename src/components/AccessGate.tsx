import { useEffect, useState, type FormEvent, type ReactNode } from 'react'
import { useNavigate } from 'react-router-dom'
import { BookOpen, BrainCircuit, CheckCircle2, Repeat, Route, ShieldCheck } from 'lucide-react'
import { LOCK_EVENT, isUnlocked, verifyKey, type VerifyResult } from '../lib/access'
import { currentKey, forgetKey, keyHint, lastLoad } from '../lib/keyring'
import { freshStart } from '../lib/session'
import InstallPanel from './InstallPanel'
import TokenPolicy from './TokenPolicy'
import KeySafety from './KeySafety'
import Credits from './Credits'
import KeyGuide from './KeyGuide'
import VisitorCount from './VisitorCount'
import AccountGate from './AccountGate'
import { currentMe, takeLoginResult } from '../lib/account'
import { DevAddressNotice } from './RememberWarning'

// 앱을 열었는데 키를 다시 넣어야 하는 까닭 (기억해 둔 키를 못 불러왔을 때)
function startMessage() {
  if (lastLoad === 'wiped')
    return '이 주소에 기억해 둔 키가 지워졌어요. 브라우저가 사이트 데이터를 지웠을 수 있어요 (창을 닫을 때 데이터 삭제 설정 · 인터넷 사용 기록 삭제 등). 키를 다시 넣어 주세요.'
  if (lastLoad === 'error') return '기억해 둔 키를 열지 못했어요 (브라우저 저장소 문제). 키를 다시 넣어 주세요.'
  return ''
}

const MESSAGES: Record<Exclude<VerifyResult, 'ok'>, string> = {
  bad: 'Codyssey가 이 키를 받지 않았어요. 콘솔에서 키를 다시 확인하거나 새로 만들어 주세요.',
  badShape: 'API 키 모양이 아니에요. 앞뒤 공백 없이 키 전체를 붙여 넣어 주세요.',
  rateLimited: '잠깐 동안 요청이 너무 많았어요. 1분 뒤에 다시 해 주세요.',
  error: '확인하지 못했어요. 인터넷이나 사수 서버가 켜져 있는지 확인해 주세요.',
}

// 터미널 프롬프트(>) 와 깜빡이는 커서(_) — "언제든 물어볼 수 있는 사수"
export function SasuMark({ size = 72 }: { size?: number }) {
  return (
    <svg className="sasu-mark" width={size} height={size} viewBox="0 0 72 72" aria-hidden="true">
      <rect width="72" height="72" rx="18" fill="var(--mark-bg)" />
      <path d="M18 24 L30 36 L18 48" fill="none" stroke="var(--mark-accent)" strokeWidth="6" strokeLinecap="round" strokeLinejoin="round" />
      <rect className="cursor" x="36" y="44" width="18" height="6" rx="3" fill="var(--mark-ink)" />
    </svg>
  )
}

// 첫 화면: 앱을 새로 열면 항상 여기서 시작한다. 기억된 키가 있으면 가려서 보여 주고 "시작하기"만 누르면 된다.
// 새로고침은 쓰던 화면 그대로.
export default function AccessGate({ children }: { children: ReactNode }) {
  const navigate = useNavigate()
  const [unlocked, setUnlocked] = useState(() => isUnlocked() && !freshStart)
  const [savedKey, setSavedKey] = useState(currentKey) // 이 기기에 기억된 키 (있으면 입력 칸 대신 보여 준다)
  const [value, setValue] = useState('')
  const [remember, setRemember] = useState(true)
  const [busy, setBusy] = useState(false)
  const [message, setMessage] = useState(startMessage)
  const [guide, setGuide] = useState(false) // API 키 발급 · 확인 방법 창
  const [login] = useState(takeLoginResult) // 디스코드에서 돌아왔을 때 결과 (?login=)
  const accountOn = currentMe().enabled // 서버가 v2(디스코드 로그인)를 켰을 때만 보인다

  useEffect(() => {
    const onLock = () => {
      setUnlocked(false)
      setSavedKey(currentKey())
      setMessage(isUnlocked() ? '' : currentMe().user ? '서버에 저장된 키를 Codyssey가 거절했어요(폐기 · 변경). 키를 다시 등록해 주세요.' : '키를 지웠거나 Codyssey가 키를 거절했어요(폐기 · 변경). 키를 다시 넣어 주세요.')
    }
    window.addEventListener(LOCK_EVENT, onLock)
    return () => window.removeEventListener(LOCK_EVENT, onLock)
  }, [])

  useEffect(() => {
    document.body.classList.toggle('locked', !unlocked)
    return () => document.body.classList.remove('locked')
  }, [unlocked])

  async function submit(e: FormEvent) {
    e.preventDefault()
    const key = savedKey ?? value
    if (!key.trim()) return
    setBusy(true)
    setMessage('')
    const result = await verifyKey(key, remember) // 기억하기를 끄고 시작하면 저장된 키를 지운다
    setBusy(false)
    if (result === 'ok') {
      setValue('')
      setUnlocked(true)
      // 어느 화면에서 잠겼든(설정에서 "다른 키로 바꾸기" 등) 접속하면 대화 화면으로
      navigate('/', { replace: true })
      return
    }
    if (result === 'bad' && savedKey) {
      // 기억된 키가 폐기됐다: 지우고 새 키를 받는다
      await forgetKey()
      setSavedKey(null)
    }
    setMessage(MESSAGES[result])
  }

  if (unlocked) return <>{children}</>

  return (
    <section className="opening">
      <DevAddressNotice />
      <SasuMark size={88} />
      <div>
        <h1 className="opening-title">사수</h1>
        <p className="opening-full">SASU · Software · Architecture · Server · Unix</p>
      </div>
      <p className="opening-tagline">답을 주는 대신, 스스로 풀게 만드는 나만의 AI 사수</p>
      <VisitorCount />

      <div className="opening-features">
        <div className="feature">
          <BrainCircuit aria-hidden size={20} />
          <b>힌트 먼저</b>
          <span>소크라테스식 튜터링</span>
        </div>
        <div className="feature">
          <Route aria-hidden size={20} />
          <b>모델 고르기</b>
          <span>GPT · Claude · Gemini</span>
        </div>
        <div className="feature">
          <Repeat aria-hidden size={20} />
          <b>학습 방</b>
          <span>README.md로 내려받기</span>
        </div>
      </div>

      {accountOn && (
        <AccountGate
          key={`${!!currentMe().user}-${!!currentMe().hasKey}`} // 로그인 · 키 상태가 바뀌면 새로 그린다
          notice={login?.message}
          onStart={() => {
            setUnlocked(true)
            navigate('/', { replace: true })
          }}
        />
      )}

      <form className="panel gate" onSubmit={submit}>
        <h2>{accountOn ? '키만 넣고 쓰기 (이 기기에만 저장)' : '내 Codyssey API 키로 시작'}</h2>
        <p className="hint">코디세이 콘솔에서 만든 개인 API 키를 붙여 넣으세요. 내 키의 월 한도로 써요.</p>
        <button type="button" className="guide-button" onClick={() => setGuide(true)}>
          <BookOpen size={15} aria-hidden /> 코디세이 API 키 발급 · 확인 방법
        </button>

        <label htmlFor="gate-input" className="sr-only">
          Codyssey API 키
        </label>
        {savedKey ? (
          <>
            <input id="gate-input" className="saved-key" type="text" readOnly value={`${keyHint(savedKey)}  ••••  이 기기에 저장된 키`} />
            <p className="saved-key-note">
              <CheckCircle2 size={15} aria-hidden /> 저장된 키가 있어요. <b>시작하기</b>만 누르면 돼요.
              <button type="button" className="link-button" onClick={() => setSavedKey(null)}>
                다른 키 넣기
              </button>
            </p>
          </>
        ) : (
          <input
            id="gate-input"
            type="password"
            autoComplete="off"
            spellCheck={false}
            placeholder="Codyssey API 키 붙여 넣기"
            value={value}
            onChange={(e) => setValue(e.target.value)}
            autoFocus
          />
        )}
        <label className="check">
          <input type="checkbox" checked={remember} onChange={(e) => setRemember(e.target.checked)} /> 이 기기에 기억하기
          <span className="check-note">{savedKey && !remember ? '(끄고 시작하면 저장된 키를 지워요)' : '(공용 PC에서는 끄세요)'}</span>
        </label>
        <p className="hint origin-note">
          키는 <b>이 주소({window.location.host})</b>에만 기억돼요. 설치한 앱 · 다른 주소로 열면 따로 넣어야 해요.
        </p>

        <p className="key-promise-line">
          <ShieldCheck size={15} aria-hidden /> 키는 <b>내 브라우저에만</b> 암호화해서 두고, 사수 서버는 <b>저장하지 않아요</b>.
        </p>

        {message && <p className="error">{message}</p>}
        <button type="submit" disabled={busy || (!savedKey && !value.trim())} autoFocus={!!savedKey}>
          {busy ? '확인 중…' : '시작하기'}
        </button>

        <details className="safety-fold">
          <summary>🔐 내 키는 어떻게 지켜지나요? (남는 위험 · 내가 할 일)</summary>
          <KeySafety />
        </details>
      </form>

      <TokenPolicy className="token-policy-main" />

      <InstallPanel compact />

      <p className="opening-foot">사수의 답은 AI가 만든 학습 자료예요. 명령 · 설정은 테스트 환경에서 먼저 확인하세요.</p>
      <Credits compact />
      {guide && <KeyGuide onClose={() => setGuide(false)} />}
    </section>
  )
}
