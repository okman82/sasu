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
})
