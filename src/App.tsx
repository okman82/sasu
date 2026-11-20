import { useEffect, type ReactNode } from 'react'
import { Link, NavLink, Route, Routes, useLocation, useNavigate } from 'react-router-dom'
import { ChevronLeft, Settings as SettingsIcon } from 'lucide-react'
import Workspace from './pages/Workspace'
import Notes from './pages/Notes'
import Settings from './pages/Settings'
import RoomForm from './pages/RoomForm'
import AccessGate, { SasuMark } from './components/AccessGate'
import UsageBar from './components/UsageBar'
import RememberWarning, { DevAddressNotice } from './components/RememberWarning'
import SyncBar from './components/SyncBar'
import { freshStart } from './lib/session'
import { Analytics } from '@vercel/analytics/react'
import { analyticsEnabled, beforeSend } from './lib/analytics'

// 방문 통계는 배포 주소에서만 (첫 화면도 세도록 잠금 화면 밖에 둔다)
const ANALYTICS = typeof window !== 'undefined' && analyticsEnabled(import.meta.env.PROD, window.location.hostname)

// 대화 밖 화면(설정 · 노트 · 방 설정)은 가운데 한 줄로, 위에 "대화로" 돌아가기
function Page({ children }: { children: ReactNode }) {
  return (
    <div className="page">
      <div className="page-inner">
        <Link to="/" className="back-link">
          <ChevronLeft size={16} aria-hidden /> 대화로
        </Link>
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

export default function App() {
  return (
    <>
    {ANALYTICS && <Analytics mode="production" beforeSend={beforeSend} />}
    <AccessGate>
      <StartAtMain />
      <div className="shell">
        <header className="appbar">
          <Link to="/" className="brand">
            <SasuMark size={26} />
            사수
          </Link>
          <span className="appbar-sub">나만의 AI 학습 튜터</span>
          <nav className="appbar-right" aria-label="설정">
            <NavLink to="/settings">
              <SettingsIcon size={17} aria-hidden /> 설정
            </NavLink>
          </nav>
        </header>
        <UsageBar />
        <RememberWarning />
        <DevAddressNotice />
        <SyncBar />
        <Routes>
          <Route path="/" element={<Workspace />} />
          <Route path="/c/:id" element={<Workspace />} />
          <Route path="/settings" element={<Page><Settings /></Page>} />
          <Route path="/notes" element={<Page><Notes /></Page>} />
          <Route path="/room/new" element={<Page><RoomForm /></Page>} />
          <Route path="/room/:id/edit" element={<Page><RoomForm /></Page>} />
          <Route path="*" element={<Page><p>페이지를 찾을 수 없어요.</p></Page>} />
        </Routes>
      </div>
    </AccessGate>
    </>
  )
}
