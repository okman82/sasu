import { useState } from 'react'
import { LogIn, LogOut, Trash2, UserRound } from 'lucide-react'
import { LOCK_EVENT } from '../lib/access'
import { LOGIN_URL, currentMe, deleteAccount, deleteServerKey, logout, type Me } from '../lib/account'

const mb = (n: number) => `${(n / 1024 / 1024).toFixed(1)}MB`

// 설정 → 디스코드 계정 (v2). 서버가 v2 를 켜지 않았으면 보이지 않는다.
export default function AccountPanel() {
  const [me, setMe] = useState<Me>(currentMe)
  if (!me.enabled) return null

  const leave = () => window.dispatchEvent(new Event(LOCK_EVENT)) // 첫 화면으로

  if (!me.user) {
    return (
      <article className="panel account-panel">
        <h2>
          <UserRound size={17} aria-hidden /> 디스코드 계정
        </h2>
        <p className="sub">코디세이 참가자는 디스코드로 로그인하면 키를 서버에 암호화해 두고 어느 기기에서든 이어 쓸 수 있어요.</p>
        <a className="button small discord-login" href={LOGIN_URL}>
          <LogIn size={16} aria-hidden /> 디스코드로 로그인
        </a>
      </article>
    )
  }

  return (
    <article className="panel account-panel">
      <h2>
        <UserRound size={17} aria-hidden /> 디스코드 계정
      </h2>
      <p className="sub">
        <b>{me.user.name}</b>님으로 로그인돼 있어요.
      </p>
      <ul className="account-facts">
        <li>서버에 저장된 API 키: {me.hasKey ? <code>{me.keyHint}</code> : '없음'} (사람마다 다른 열쇠로 암호화)</li>
        {me.usage && (
          <li>
            서버에 저장한 기록: {me.usage.records}개 · {mb(me.usage.bytes)} / {mb(me.usage.quota)}
          </li>
        )}
        <li>로그인은 7일 동안 유지돼요. 다시 로그인할 때 코디세이 참가자 역할을 다시 확인해요.</li>
      </ul>
      <div className="share-actions">
        <button
          type="button"
          className="small secondary"
          onClick={async () => {
            await logout()
            setMe(currentMe())
            leave()
          }}
        >
          <LogOut size={16} aria-hidden /> 로그아웃
        </button>
        {me.hasKey && (
          <button
            type="button"
            className="small secondary"
            onClick={async () => {
              if (!confirm('서버에 저장된 API 키를 지울까요? 다음에 질문하려면 키를 다시 등록해야 해요.')) return
              await deleteServerKey()
              setMe(currentMe())
              leave()
            }}
          >
            <Trash2 size={16} aria-hidden /> 서버의 키 지우기
          </button>
        )}
        <button
          type="button"
          className="small danger"
          onClick={async () => {
            if (!confirm('계정을 지울까요? 서버에 저장된 키 · 기록 · 로그인이 모두 지워지고 되돌릴 수 없어요. (이 기기 안의 기록은 남아요)')) return
            if (await deleteAccount()) {
              setMe(currentMe())
              leave()
            } else alert('지우지 못했어요. 잠시 뒤 다시 해 주세요.')
          }}
        >
          <Trash2 size={16} aria-hidden /> 계정 지우기
        </button>
      </div>
    </article>
  )
}
