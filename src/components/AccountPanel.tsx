import { useEffect, useState } from 'react'
import { CloudOff, CloudUpload, LogOut, RefreshCw, ShieldCheck, Trash2, UserRound } from 'lucide-react'
import { LOCK_EVENT } from '../lib/access'
import { currentMe, deleteAccount, deleteServerKey, logout, type Me } from '../lib/account'
import DiscordLogin from './DiscordLogin'
import PrivacyNotice from './PrivacyNotice'
import { useToast } from './ui/Toast'
import { SYNC_STATE, disableSync, enableSync, syncConsent, syncNow, syncState, type SyncState } from '../lib/sync'

const mb = (n: number) => `${(n / 1024 / 1024).toFixed(1)}MB`
const clock = (t: number | null) => (t ? new Date(t).toLocaleTimeString('ko-KR', { hour: '2-digit', minute: '2-digit' }) : '아직 없음')

function statusText(s: SyncState, on: boolean) {
  if (!on) return { text: '꺼짐 — 이 기기의 기록은 이 기기에만 있어요.', warn: false }
  switch (s.status) {
    case 'running':
      return { text: '동기화 중…', warn: false }
    case 'quota':
      return { text: '서버 저장 한도(20MB)를 넘어 더 올리지 못했어요. 오래된 대화를 지우면 다시 올라가요.', warn: true }
    case 'login':
      return { text: '로그인이 끝나서 멈췄어요. 다시 로그인해 주세요.', warn: true }
    case 'offline':
      return { text: '인터넷 연결이 없어 잠시 멈췄어요. 연결되면 다시 동기화해요.', warn: true }
    case 'error':
      return { text: `동기화하지 못했어요${s.detail ? ` (${s.detail})` : ''}. 잠시 뒤 다시 해 볼게요.`, warn: true }
    default:
      return { text: `켜짐 · 마지막 동기화 ${clock(s.lastAt)} · 올릴 항목 ${s.pending}개`, warn: false }
  }
}

// 기록 동기화 켜기 · 끄기 · 지금 동기화
function SyncSection() {
  const [s, setS] = useState<SyncState>(syncState)
  const [on, setOn] = useState(syncConsent() === 'on')
  useEffect(() => {
    const onState = (e: Event) => {
      setS((e as CustomEvent<SyncState>).detail)
      setOn(syncConsent() === 'on')
    }
    window.addEventListener(SYNC_STATE, onState)
    return () => window.removeEventListener(SYNC_STATE, onState)
  }, [])
  const st = statusText(s, on)
  return (
    <>
      <h3 className="account-sub">기록 동기화</h3>
      <p className={st.warn ? 'sync-status warn' : 'sync-status'}>{st.text}</p>
      <div className="share-actions">
        {on ? (
          <>
            <button type="button" className="small secondary" disabled={s.status === 'running'} onClick={() => void syncNow()}>
              <RefreshCw size={16} aria-hidden /> 지금 동기화
            </button>
            <button
              type="button"
              className="small secondary"
              onClick={async () => {
                if (!confirm('이 기기의 동기화를 끌까요? 서버에 올린 기록은 그대로 남고, 이 기기의 기록도 지워지지 않아요.')) return
                await disableSync()
              }}
            >
              <CloudOff size={16} aria-hidden /> 동기화 끄기
            </button>
          </>
        ) : (
          <button type="button" className="small" onClick={() => void enableSync(true)}>
            <CloudUpload size={16} aria-hidden /> 동기화 켜기 (이 기기 기록 올리기)
          </button>
        )}
      </div>
    </>
  )
}

// 설정 → 디스코드 계정 (v2). 서버가 v2 를 켜지 않았으면 보이지 않는다.
export default function AccountPanel() {
  const [me, setMe] = useState<Me>(currentMe)
  const [privacy, setPrivacy] = useState(false)
  const toast = useToast()
  if (!me.enabled) return null

  const leave = () => window.dispatchEvent(new CustomEvent(LOCK_EVENT, { detail: { reason: 'logout' } })) // 첫 화면으로

  if (!me.user) {
    return (
      <article className="panel account-panel">
        <h2>
          <UserRound size={17} aria-hidden /> 디스코드 계정
        </h2>
        <p className="sub">코디세이 참가자는 디스코드로 로그인하면 키를 서버에 암호화해 두고 어느 기기에서든 이어 쓸 수 있어요.</p>
        <DiscordLogin compact />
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
      <button type="button" className="link-button privacy-link" onClick={() => setPrivacy(true)}>
        <ShieldCheck size={14} aria-hidden /> 개인정보 수집 · 이용 안내 보기
      </button>
      {privacy && <PrivacyNotice onClose={() => setPrivacy(false)} />}
      <SyncSection />
      <h3 className="account-sub">계정</h3>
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
            } else toast('계정을 지우지 못했어요. 잠시 뒤 다시 해 주세요.', 'error')
          }}
        >
          <Trash2 size={16} aria-hidden /> 계정 지우기
        </button>
      </div>
    </article>
  )
}
