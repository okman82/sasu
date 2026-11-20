import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import { BrowserRouter } from 'react-router-dom'
// 글꼴: Pretendard (한글 · 영문 UI 글꼴). 쓰는 글자 묶음만 그때그때 받는다 (dynamic subset)
import 'pretendard/dist/web/variable/pretendardvariable-dynamic-subset.css'
import './styles/tokens.css'
import App from './App'
import './index.css'
import './styles/ui.css'
import './styles/shell.css'
import './styles/opening.css'
import { ToastProvider } from './components/ui/Toast'
import BootErrorBoundary from './components/BootErrorBoundary'
import { startInstallListener } from './lib/install'
import { initAuth } from './lib/access'
import { applyTheme, watchSystemTheme } from './lib/theme'

applyTheme()
watchSystemTheme()

startInstallListener()

// 저장된 개인 키를 먼저 풀어 두고 그린다 (잠금 화면이 잠깐 깜빡이지 않게)
initAuth().finally(() => {
  ;(window as unknown as { __sasuBooted?: boolean }).__sasuBooted = true // 앱이 뜸 → 지킴이(boot-guard.js) 안내를 띄우지 않는다
  createRoot(document.getElementById('root')!).render(
    <StrictMode>
      <BootErrorBoundary>
        <BrowserRouter>
          <ToastProvider>
            <App />
          </ToastProvider>
        </BrowserRouter>
      </BootErrorBoundary>
    </StrictMode>,
  )
  // 로딩 화면(public/sasu-loader.js)이 떠 있었다면 첫 화면이 그려진 다음 서서히 걷는다
  // (화면 그리기 신호는 창이 가려져 있으면 늦게 와서, 짧은 시간 뒤에도 한 번 더 부른다 — 두 번 불러도 괜찮음)
  const hideLoader = () => (window as unknown as { SasuLoader?: { hide: () => void } }).SasuLoader?.hide()
  requestAnimationFrame(hideLoader)
  setTimeout(hideLoader, 300)
})
