import { useEffect, useState, type FormEvent, type ReactNode } from 'react'
import { useNavigate } from 'react-router-dom'
import { ArrowRight, BookOpen, BrainCircuit, CheckCircle2, KeyRound, Lock, Repeat, Route, ShieldCheck, Sparkles } from 'lucide-react'
import { LOCK_EVENT, isUnlocked, verifyKey, type VerifyResult } from '../lib/access'
import { AUTH_CHANGED } from '../lib/timeout'
import { currentKey, forgetKey, keyHint, lastLoad } from '../lib/keyring'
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

// 첫 화면: 처음 왔거나(키 · 로그인 없음) 키가 거절됐을 때만 보인다.
// 키가 기억돼 있거나 디스코드로 로그인 + 서버 키가 있으면 건너뛰고 바로 대화 화면으로 (2026-11-21).
export default function AccessGate({ children }: { children: ReactNode }) {
  const navigate = useNavigate()
  const [unlocked, setUnlocked] = useState(isUnlocked)
  const [, refresh] = useState(0) // 로그아웃 · 늦게 온 로그인 확인 뒤 다시 그린다
  const [savedKey, setSavedKey] = useState(currentKey) // 이 기기에 기억된 키 (있으면 입력 칸 대신 보여 준다)
  const [value, setValue] = useState('')
  const [remember, setRemember] = useState(true)
  const [busy, setBusy] = useState(false)
  const [message, setMessage] = useState(startMessage)
  const [guide, setGuide] = useState(false) // API 키 발급 · 확인 방법 창
  const [login] = useState(takeLoginResult) // 디스코드에서 돌아왔을 때 결과 (?login=)
  const accountOn = currentMe().enabled // 서버가 v2(디스코드 로그인)를 켰을 때만 보인다
  const signedIn = accountOn && !!currentMe().user // 디스코드로 로그인했으면 "키만 넣고 쓰기"는 숨긴다 (키 등록도 로그인 칸에서)

  useEffect(() => {
    const onLock = (e: Event) => {
      const reason = (e as CustomEvent<{ reason?: string }>).detail?.reason
      setUnlocked(false)
      setSavedKey(currentKey())
      refresh((n) => n + 1)
      if (reason === 'logout' || reason === 'home') setMessage('')
      else if (reason === 'change') setMessage('새 키를 넣어 주세요.')
      else setMessage(isUnlocked() ? '' : currentMe().user ? '서버에 저장된 키를 Codyssey가 거절했어요(폐기 · 변경). 키를 다시 등록해 주세요.' : 'Codyssey가 키를 거절했어요(폐기 · 변경). 키를 다시 넣어 주세요.')
    }
    // 저장된 키 · 로그인 확인이 늦게 끝나면(느린 인터넷) 그때 바로 들어가거나 로그인 칸을 보인다
    const onAuth = () => {
      if (isUnlocked()) setUnlocked(true)
      else {
        setSavedKey(currentKey())
        refresh((n) => n + 1)
      }
    }
    window.addEventListener(LOCK_EVENT, onLock)
    window.addEventListener(AUTH_CHANGED, onAuth)
    return () => {
      window.removeEventListener(LOCK_EVENT, onLock)
      window.removeEventListener(AUTH_CHANGED, onAuth)
    }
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
      <div className="opening-glow" aria-hidden />
      <DevAddressNotice />

      <div className="opening-card">
        <div className="opening-hero">
          <div className="opening-brand">
            <SasuMark size={40} />
            <span className="opening-name">사수</span>
            <span className="opening-full">Software · Architecture · Server · Unix</span>
          </div>
          <h1 className="opening-title">
            필요할 땐 답을,{' '}
            <br className="br-wide" />
            배울 땐 힌트를 주는{' '}
            <br />
            <em>나만의 AI 사수</em>
          </h1>
          <ul className="opening-features">
            <li>
              <BrainCircuit aria-hidden size={18} /> 힌트 먼저 · 소크라테스식 튜터링
            </li>
            <li>
              <Route aria-hidden size={18} /> GPT · Claude · Gemini 골라 쓰기
            </li>
            <li>
              <Repeat aria-hidden size={18} /> {accountOn ? 'PC · 휴대폰 기록 동기화' : '학습 방 · README.md 정리'}
            </li>
          </ul>
          <VisitorCount />
        </div>

        <div className="opening-start">
          <h2 className="opening-start-title">
            <Sparkles size={18} aria-hidden /> 시작하기
          </h2>
          <p className="opening-start-sub">{accountOn ? '코디세이 참가자는 디스코드로 로그인하면 키를 한 번만 넣어요.' : '코디세이 콘솔에서 만든 내 API 키로 시작해요.'}</p>

          {accountOn && (
            <AccountGate
              key={`${!!currentMe().user}-${!!currentMe().hasKey}`} // 로그인 · 키 상태가 바뀌면 새로 그린다
              notice={login?.message}
              onChange={() => refresh((n) => n + 1)}
              onStart={() => {
                setUnlocked(true)
                navigate('/', { replace: true })
              }}
            />
          )}

          {accountOn && !signedIn && <div className="opening-or">또는 키만 넣고 쓰기 (이 기기에만 저장)</div>}

          {!signedIn && (
            <form className="gate" onSubmit={submit}>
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
                <div className="key-field">
                  <KeyRound size={16} aria-hidden />
                  <input
                    id="gate-input"
                    type="password"
                    autoComplete="off"
                    spellCheck={false}
                    placeholder="Codyssey API 키 붙여 넣기"
                    value={value}
                    onChange={(e) => setValue(e.target.value)}
                    autoFocus={!accountOn}
                  />
                </div>
              )}
              <label className="check">
                <input type="checkbox" checked={remember} onChange={(e) => setRemember(e.target.checked)} /> 이 기기에 기억하기
                <span className="check-note">{savedKey && !remember ? '(끄고 시작하면 저장된 키를 지워요)' : '(공용 PC에서는 끄세요)'}</span>
              </label>

              {message && <p className="error">{message}</p>}
              <button type="submit" className={accountOn ? 'secondary key-start' : 'key-start'} disabled={busy || (!savedKey && !value.trim())} autoFocus={!!savedKey}>
                {busy ? '확인 중…' : savedKey ? '시작하기' : '키로 시작'} {!busy && <ArrowRight size={16} aria-hidden />}
              </button>
              <p className="key-promise-line">
                <ShieldCheck size={15} aria-hidden /> 키는 <b>이 브라우저({window.location.host})에만</b> 암호화해서 두고, 사수 서버는 저장하지 않아요.
              </p>
            </form>
          )}

          <div className="opening-links">
            <button type="button" className="link-button" onClick={() => setGuide(true)}>
              <BookOpen size={14} aria-hidden /> 키 발급 · 확인 방법
            </button>
            <details className="safety-fold">
              <summary>
                <Lock size={14} aria-hidden /> 내 키는 어떻게 지켜지나요?
              </summary>
              <KeySafety />
            </details>
          </div>
        </div>
      </div>

      <footer className="opening-below">
        <TokenPolicy className="opening-policy" />
        <InstallPanel compact />
        <p className="opening-foot">사수의 답은 AI가 만든 학습 자료예요. 명령 · 설정은 테스트 환경에서 먼저 확인하세요.</p>
        <Credits compact />
      </footer>
      {guide && <KeyGuide onClose={() => setGuide(false)} />}
    </section>
  )
}
