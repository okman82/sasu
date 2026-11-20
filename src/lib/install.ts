// 앱 설치(PWA): 크롬·엣지·삼성 인터넷은 설치 창을 띄울 수 있고, 아이폰 사파리는 "홈 화면에 추가"로 안내한다.
import { useEffect, useState } from 'react'

interface InstallPromptEvent extends Event {
  prompt: () => Promise<void>
  userChoice: Promise<{ outcome: 'accepted' | 'dismissed' }>
}

let deferred: InstallPromptEvent | null = null
const listeners = new Set<() => void>()
const notify = () => listeners.forEach((f) => f())

// 이 이벤트는 앱이 열리자마자 한 번 오므로 화면보다 먼저 받아 둔다.
export function startInstallListener() {
  window.addEventListener('beforeinstallprompt', (e) => {
    e.preventDefault()
    deferred = e as InstallPromptEvent
    notify()
  })
  window.addEventListener('appinstalled', () => {
    deferred = null
    notify()
  })
  if ('serviceWorker' in navigator && import.meta.env.PROD) {
    // 새 버전의 서비스 워커가 자리 잡아도 화면을 다시 열지 않는다 — 화면을 열 때 이미 최신 파일을 받으므로 (sw.js: 화면 이동은 no-store).
    // 예전에는 막 연 참이면 한 번 새로 열었는데, 배포마다 첫 화면이 한 번 깜빡여서 뺐다 (2026-11-21).
    // 오래 켜 둔 창(15초 넘게)만 "새 버전이 준비됐어요" 알림을 띄운다. 처음 설치 때는 그대로.
    const hadController = !!navigator.serviceWorker.controller
    const openedAt = Date.now()
    navigator.serviceWorker.addEventListener('controllerchange', () => {
      if (hadController && Date.now() - openedAt > 15_000) window.dispatchEvent(new Event(APP_UPDATED))
    })
    navigator.serviceWorker.register('/sw.js').catch(() => {})
    // 오래 켜 둔 창 · 설치한 앱: 다시 볼 때 새 버전이 있는지 확인
    document.addEventListener('visibilitychange', () => {
      if (document.visibilityState === 'visible') navigator.serviceWorker.getRegistration().then((r) => r?.update()).catch(() => {})
    })
  }
  // 배포가 바뀐 뒤 예전 창에서 나중에 받는 파일(PDF 읽기 도구 등)을 못 찾으면 새로고침을 권한다
  window.addEventListener('vite:preloadError', (e) => {
    e.preventDefault()
    window.dispatchEvent(new Event(APP_UPDATED))
  })
}

export const APP_UPDATED = 'sasu-app-updated'

export function isStandalone() {
  return (
    window.matchMedia?.('(display-mode: standalone)').matches ||
    (navigator as Navigator & { standalone?: boolean }).standalone === true
  )
}

export function isIos() {
  return /iphone|ipad|ipod/i.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1)
}

export function useInstall() {
  const [, setTick] = useState(0)
  useEffect(() => {
    const f = () => setTick((n) => n + 1)
    listeners.add(f)
    return () => {
      listeners.delete(f)
    }
  }, [])
  return {
    canPrompt: !!deferred,
    installed: isStandalone(),
    ios: isIos(),
    async install() {
      if (!deferred) return false
      const e = deferred
      deferred = null
      await e.prompt()
      const { outcome } = await e.userChoice
      notify()
      return outcome === 'accepted'
    },
  }
}
