import { Link, NavLink, Route, Routes } from 'react-router-dom'
import { Home as HomeIcon, NotebookPen, Settings as SettingsIcon } from 'lucide-react'
import Home from './pages/Home'
import Chat from './pages/Chat'
import Notes from './pages/Notes'
import Settings from './pages/Settings'
import RoomForm from './pages/RoomForm'
import RoomPage from './pages/RoomPage'
import AccessGate, { SasuMark } from './components/AccessGate'

export default function App() {
  return (
    <>
      <header className="topbar">
        <Link to="/" className="brand">
          <SasuMark size={28} />
          <span>사수</span>
        </Link>
        <nav className="topnav" aria-label="주요 화면">
          <NavLink to="/" end>
            <HomeIcon size={16} aria-hidden /> 홈
          </NavLink>
          <NavLink to="/notes">
            <NotebookPen size={16} aria-hidden /> 노트
          </NavLink>
          <NavLink to="/settings">
            <SettingsIcon size={16} aria-hidden /> 설정
          </NavLink>
        </nav>
      </header>
      <main>
        <AccessGate>
          <Routes>
            <Route path="/" element={<Home />} />
            <Route path="/room/new" element={<RoomForm />} />
            <Route path="/room/:id" element={<RoomPage />} />
            <Route path="/room/:id/edit" element={<RoomForm />} />
            <Route path="/chat/:id" element={<Chat />} />
            <Route path="/notes" element={<Notes />} />
            <Route path="/settings" element={<Settings />} />
            <Route
              path="*"
              element={
                <p>
                  페이지를 찾을 수 없어요. <Link to="/">홈으로</Link>
                </p>
              }
            />
          </Routes>
        </AccessGate>
      </main>
    </>
  )
}
