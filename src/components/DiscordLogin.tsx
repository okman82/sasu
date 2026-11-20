import { useState } from 'react'
import { LogIn } from 'lucide-react'
import { loginUrl } from '../lib/account'
import PrivacyNotice from './PrivacyNotice'

// 디스코드 로그인 버튼 + 개인정보 수집 · 이용 동의(필수). 동의해야 버튼이 눌린다.
export default function DiscordLogin({ compact = false }: { compact?: boolean }) {
  const [agree, setAgree] = useState(false)
  const [show, setShow] = useState(false)
  return (
    <div className={compact ? 'discord-login-box compact' : 'discord-login-box'}>
      <label className="check privacy-check">
        <input type="checkbox" checked={agree} onChange={(e) => setAgree(e.target.checked)} />
        <span>
          <b>(필수)</b> 개인정보 수집 · 이용에 동의해요{' '}
          <button type="button" className="link-button" onClick={() => setShow(true)}>
            안내 보기
          </button>
        </span>
      </label>
      {agree ? (
        <a className={compact ? 'button small discord-login' : 'button discord-login'} href={loginUrl()}>
          <LogIn size={compact ? 16 : 17} aria-hidden /> 디스코드로 로그인
        </a>
      ) : (
        <button type="button" className={compact ? 'small discord-login' : 'discord-login'} disabled>
          <LogIn size={compact ? 16 : 17} aria-hidden /> 디스코드로 로그인
        </button>
      )}
      {show && <PrivacyNotice onClose={() => setShow(false)} />}
    </div>
  )
}
