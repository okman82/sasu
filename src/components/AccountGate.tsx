import { useState, type FormEvent } from 'react'
import { LogIn, LogOut, ShieldCheck } from 'lucide-react'
import { LOGIN_URL, currentMe, logout, saveServerKey, type Me, type SaveKeyResult } from '../lib/account'

const KEY_MESSAGES: Record<Exclude<SaveKeyResult, 'ok'>, string> = {
  bad: 'Codyssey가 이 키를 받지 않았어요. 키 발급 때 API 호환 방식을 OpenAI로 골랐는지 확인해 주세요.',
  badShape: 'API 키 모양이 아니에요. 앞뒤 공백 없이 키 전체를 붙여 넣어 주세요.',
  rateLimited: '잠깐 동안 요청이 너무 많았어요. 1분 뒤에 다시 해 주세요.',
  login: '로그인이 끝났어요. 다시 로그인해 주세요.',
  error: '저장하지 못했어요. 잠시 뒤 다시 해 주세요.',
}

// 첫 화면의 v2 칸: 디스코드로 로그인 → (처음 한 번) 키 등록 → 시작하기
export default function AccountGate({ onStart, notice }: { onStart: () => void; notice?: string }) {
  const [me, setMe] = useState<Me>(currentMe)
  const [value, setValue] = useState('')
  const [busy, setBusy] = useState(false)
  const [message, setMessage] = useState(notice ?? '')

  async function register(e: FormEvent) {
    e.preventDefault()
    if (!value.trim()) return
    setBusy(true)
    setMessage('')
    const r = await saveServerKey(value)
    setBusy(false)
    if (r === 'ok') {
      setValue('')
      onStart()
      return
    }
    if (r === 'login') setMe({ ...currentMe(), user: null })
    setMessage(KEY_MESSAGES[r])
  }

  async function signOut() {
    await logout()
    setMe(currentMe())
    setMessage('')
  }

  return (
    <section className="panel gate account-gate" aria-labelledby="account-gate-title">
      <h2 id="account-gate-title">디스코드로 로그인</h2>

      {!me.user && (
        <>
          <p className="hint">
            코디세이 참가자는 디스코드로 로그인하고 API 키를 <b>한 번만</b> 등록하면, PC · 휴대폰 어디서든 키를 다시 넣지 않아요.
          </p>
          <a className="button discord-login" href={LOGIN_URL}>
            <LogIn size={17} aria-hidden /> 디스코드로 로그인
          </a>
        </>
      )}

      {me.user && me.hasKey && (
        <>
          <p className="hint">
            <b>{me.user.name}</b>님으로 로그인돼 있어요 · 서버에 저장된 키 <code>{me.keyHint}</code>
          </p>
          <button type="button" className="account-start" onClick={onStart}>
            시작하기
          </button>
        </>
      )}

      {me.user && !me.hasKey && (
        <form onSubmit={register}>
          <p className="hint">
            <b>{me.user.name}</b>님, Codyssey API 키를 <b>한 번</b> 등록해 주세요. 서버에 암호화해 두고, 다음부터는 로그인만 하면 돼요.
          </p>
          <label htmlFor="account-key" className="sr-only">
            Codyssey API 키
          </label>
          <input
            id="account-key"
            type="password"
            autoComplete="off"
            spellCheck={false}
            placeholder="Codyssey API 키 붙여 넣기 (OpenAI 호환 방식)"
            value={value}
            onChange={(e) => setValue(e.target.value)}
          />
          <button type="submit" className="account-start" disabled={busy || !value.trim()}>
            {busy ? '확인 중…' : '등록하고 시작하기'}
          </button>
        </form>
      )}

      {message && <p className="error">{message}</p>}

      {me.user && (
        <button type="button" className="link-button account-logout" onClick={signOut}>
          <LogOut size={14} aria-hidden /> 로그아웃
        </button>
      )}

      <p className="key-promise-line">
        <ShieldCheck size={15} aria-hidden /> 로그인하면 키는 <b>사수 서버에 암호화</b>해서 저장돼요 (끝 4자리만 보여요). 기록 동기화를 켜면 학습 기록도 암호화해 올려요. 설정에서 언제든 끄거나 지울 수 있어요.
      </p>
    </section>
  )
}
