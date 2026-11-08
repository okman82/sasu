import type { ReactNode } from 'react'
import { Link, NavLink, Route, Routes } from 'react-router-dom'
import { ChevronLeft, Settings as SettingsIcon } from 'lucide-react'
import Workspace from './pages/Workspace'
import Notes from './pages/Notes'
import Settings from './pages/Settings'
import RoomForm from './pages/RoomForm'
import AccessGate, { SasuMark } from './components/AccessGate'
import UsageBar from './components/UsageBar'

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

export default function App() {
  return (
    <AccessGate>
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
  )
}
