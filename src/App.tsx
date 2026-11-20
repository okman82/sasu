import { useEffect, useState, type ReactNode } from 'react'
import { Link, Route, Routes, useLocation, useNavigate } from 'react-router-dom'
import { ChevronLeft, House, Library, LogOut, Menu as MenuIcon, Monitor, Moon, Settings as SettingsIcon, Sun, UserRound } from 'lucide-react'
import Workspace from './pages/Workspace'
import Notes from './pages/Notes'
import Settings from './pages/Settings'
import RoomForm from './pages/RoomForm'
import History from './pages/History'
import Favorites from './pages/Favorites'
import Materials from './pages/Materials'
import AccessGate, { SasuMark } from './components/AccessGate'
import Sidebar from './components/Sidebar'
import Menu from './components/ui/Menu'
import UsageBar from './components/UsageBar'
import RememberWarning, { DevAddressNotice } from './components/RememberWarning'
import SyncBar from './components/SyncBar'
import { freshStart } from './lib/session'
import { WorkspaceProvider, useWorkspace } from './lib/workspace'
import { resolvedTheme, setThemePref, themePref, type ThemePref } from './lib/theme'
import { currentMe, logout } from './lib/account'
import { LOCK_EVENT, lock } from './lib/access'
import { currentKey } from './lib/keyring'
import { Analytics } from '@vercel/analytics/react'
import { analyticsEnabled, beforeSend } from './lib/analytics'
import { loadVisits } from './lib/visits'
import { DB_BLOCKED } from './lib/db'
import { APP_UPDATED } from './lib/install'
import { useToast } from './components/ui/Toast'

// 방문 통계는 배포 주소에서만 (첫 화면도 세도록 잠금 화면 밖에 둔다)
const ANALYTICS = typeof window !== 'undefined' && analyticsEnabled(import.meta.env.PROD, window.location.hostname)

// 대화 밖 화면(설정 · 기록 · 자료 · 방 설정)은 가운데 한 줄로. 휴대폰에서는 위에 "대화로" 돌아가기
function Page({ children, back = true, wide = false }: { children: ReactNode; back?: boolean; wide?: boolean }) {
  return (
    <div className="page">
      <div className={wide ? 'page-inner wide' : 'page-inner'}>
        {back && (
          <Link to="/" className="back-link">
            <ChevronLeft size={16} aria-hidden /> 대화로
          </Link>
        )}
        {children}
      </div>
    </div>
  )
}

// 앱을 새로 열었는데 지난번 대화 주소(/c/…)가 복원됐으면 새 대화로 시작한다
function StartAtMain() {
  const navigate = useNavigate()
  const { pathname } = useLocation()
  useEffect(() => {
    if (freshStart && pathname.startsWith('/c/')) navigate('/', { replace: true })
    // 앱이 켜질 때 한 번만 본다
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])
  return null
}

const THEME_ICON = { light: Sun, dark: Moon, system: Monitor }

// 위쪽 막대: (휴대폰) 메뉴 · 사수 · 테마 · 내 메뉴
function AppBar() {
  const ws = useWorkspace()
  const navigate = useNavigate()
  const [pref, setPref] = useState<ThemePref>(themePref)
  const me = currentMe()
  const ThemeIcon = THEME_ICON[pref]
  const pick = (p: ThemePref) => {
    setPref(p)
    setThemePref(p)
  }
  const name = me.user?.name
  return (
    <header className="appbar">
      {ws.narrow && (
        <button className="icon-button appbar-icon" onClick={() => ws.setDrawer(true)} aria-label="메뉴 열기" aria-expanded={ws.drawer} aria-controls="app-sidebar">
          <MenuIcon size={20} aria-hidden />
        </button>
      )}
      <Link to="/" className="brand">
        <SasuMark size={26} />
        사수
      </Link>
      <span className="appbar-sub">나만의 AI 학습 튜터</span>
      <div className="appbar-right">
        <Menu
          className="appbar-menu"
          label={`화면 테마: ${pref === 'system' ? `시스템(${resolvedTheme() === 'dark' ? '다크' : '라이트'})` : pref === 'dark' ? '다크' : '라이트'}`}
          trigger={<ThemeIcon size={18} aria-hidden />}
          items={[
            { label: '라이트', icon: <Sun size={15} aria-hidden />, onSelect: () => pick('light') },
            { label: '다크', icon: <Moon size={15} aria-hidden />, onSelect: () => pick('dark') },
            { label: '시스템 따라가기', icon: <Monitor size={15} aria-hidden />, onSelect: () => pick('system') },
          ]}
        />
        <Menu
          className="appbar-menu"
          label="내 메뉴"
          trigger={
            <span className="avatar" aria-hidden>
              {name ? name.slice(0, 1) : <UserRound size={16} />}
            </span>
          }
          items={[
            // 로그인 · 키는 그대로 두고 첫 화면만 다시 본다 ("시작하기"로 돌아옴)
            { label: '첫 화면 보기', icon: <House size={15} aria-hidden />, onSelect: () => window.dispatchEvent(new CustomEvent(LOCK_EVENT, { detail: { reason: 'home' } })) },
            { label: '설정', icon: <SettingsIcon size={15} aria-hidden />, onSelect: () => navigate('/settings') },
            { label: '학습 자료 · 노트', icon: <Library size={15} aria-hidden />, onSelect: () => navigate('/materials') },
            ...(me.user
              ? [
                  {
                    label: `로그아웃 (${name})`,
                    icon: <LogOut size={15} aria-hidden />,
                    onSelect: async () => {
                      await logout()
                      window.dispatchEvent(new CustomEvent(LOCK_EVENT, { detail: { reason: 'logout' } })) // 첫 화면으로
                    },
                  },
                ]
              : currentKey()
                ? [
                    {
                      // 키만 넣고 쓰는 중: 이 기기에 저장한 키를 지우고 첫 화면으로 (디스코드 로그아웃과 같은 자리)
                      label: '로그아웃 (이 기기의 키 지우기)',
                      icon: <LogOut size={15} aria-hidden />,
                      onSelect: () => {
                        if (confirm('이 기기에 저장된 API 키를 지우고 첫 화면으로 갈까요?\n다시 쓰려면 키를 넣어야 해요. 학습 기록은 그대로 남아요.')) void lock(true, 'logout')
                      },
                    },
                  ]
                : []),
          ]}
        />
      </div>
    </header>
  )
}

// Alt+N: 어디서든 새 대화
function Shortcuts() {
  const navigate = useNavigate()
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.altKey && !e.ctrlKey && !e.metaKey && (e.key === 'n' || e.key === 'N' || e.code === 'KeyN')) {
        e.preventDefault()
        navigate('/')
        requestAnimationFrame(() => document.querySelector<HTMLTextAreaElement>('.composer textarea')?.focus())
      }
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [navigate])
  return null
}

function Shell() {
  const { narrow } = useWorkspace()
  const toast = useToast()
  // 저장소를 새로 고치지 못함(예전 버전 창이 열려 있음) · 새 버전 준비됨 알림
  useEffect(() => {
    const onBlocked = () => toast('다른 창이나 설치한 사수 앱이 예전 버전으로 열려 있어 기록을 불러오지 못하고 있어요. 그 창을 닫으면 바로 보여요.', 'error')
    const onUpdated = () => toast('새 버전이 준비됐어요. 새로고침하면 적용돼요.', 'info')
    window.addEventListener(DB_BLOCKED, onBlocked)
    window.addEventListener(APP_UPDATED, onUpdated)
    return () => {
      window.removeEventListener(DB_BLOCKED, onBlocked)
      window.removeEventListener(APP_UPDATED, onUpdated)
    }
  }, [toast])
  return (
    <div className="shell">
      <a href="#main" className="skip-link">
        본문으로 건너뛰기
      </a>
      <AppBar />
      <UsageBar />
      <RememberWarning />
      <DevAddressNotice />
      <SyncBar />
      <div className="frame">
        <Sidebar />
        <main id="main" className="main" tabIndex={-1}>
          <Routes>
            <Route path="/" element={<Workspace />} />
            <Route path="/c/:id" element={<Workspace />} />
            <Route path="/history" element={<Page back={narrow}><History /></Page>} />
            <Route path="/favorites" element={<Page back={narrow}><Favorites /></Page>} />
            <Route path="/materials" element={<Page back={narrow}><Materials /></Page>} />
            <Route path="/settings" element={<Page back={narrow} wide><Settings /></Page>} />
            <Route path="/notes" element={<Page back={narrow}><Notes /></Page>} />
            <Route path="/room/new" element={<Page><RoomForm /></Page>} />
            <Route path="/room/:id/edit" element={<Page><RoomForm /></Page>} />
            <Route path="*" element={<Page><p>페이지를 찾을 수 없어요.</p></Page>} />
          </Routes>
        </main>
      </div>
    </div>
  )
}

export default function App() {
  // 방문자 수: 첫 화면을 건너뛰어도 앱을 열 때마다 센다 (이 브라우저는 하루 한 번)
  useEffect(() => {
    void loadVisits()
  }, [])
  return (
    <>
      {ANALYTICS && <Analytics mode="production" beforeSend={beforeSend} />}
      <AccessGate>
        <StartAtMain />
        <WorkspaceProvider>
          <Shortcuts />
          <Shell />
        </WorkspaceProvider>
      </AccessGate>
    </>
  )
}
