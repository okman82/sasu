import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import { BrowserRouter } from 'react-router-dom'
import '@fontsource/noto-sans-kr/400.css'
import '@fontsource/noto-sans-kr/700.css'
import App from './App'
import './index.css'
import { startInstallListener } from './lib/install'
import { initAuth } from './lib/access'

startInstallListener()

// 저장된 개인 키를 먼저 풀어 두고 그린다 (잠금 화면이 잠깐 깜빡이지 않게)
initAuth().finally(() => {
  createRoot(document.getElementById('root')!).render(
    <StrictMode>
      <BrowserRouter>
        <App />
      </BrowserRouter>
    </StrictMode>,
  )
})
