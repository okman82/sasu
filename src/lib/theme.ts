// 화면 테마: 라이트 · 다크 · 시스템 따라가기. 고른 값은 이 브라우저에만 기억한다 (public/theme-init.js 가 첫 화면 전에 적용).
export type ThemePref = 'light' | 'dark' | 'system'
const KEY = 'sasu-theme'

export function themePref(): ThemePref {
  try {
    const v = localStorage.getItem(KEY)
    return v === 'light' || v === 'dark' ? v : 'system'
  } catch {
    return 'system'
  }
}

const systemDark = () => typeof window !== 'undefined' && !!window.matchMedia?.('(prefers-color-scheme: dark)').matches

export function resolvedTheme(pref: ThemePref = themePref()): 'light' | 'dark' {
  return pref === 'system' ? (systemDark() ? 'dark' : 'light') : pref
}

export function applyTheme(pref: ThemePref = themePref()) {
  if (typeof document === 'undefined') return
  const t = resolvedTheme(pref)
  document.documentElement.setAttribute('data-theme', t)
  document.querySelector('meta[name="theme-color"]')?.setAttribute('content', t === 'dark' ? '#121821' : '#2a3a4d')
}

export function setThemePref(pref: ThemePref) {
  try {
    if (pref === 'system') localStorage.removeItem(KEY)
    else localStorage.setItem(KEY, pref)
  } catch {
    /* 저장이 막혀도 지금 창에는 적용 */
  }
  applyTheme(pref)
}

// "시스템 따라가기"일 때 OS 설정이 바뀌면 바로 따라간다
export function watchSystemTheme() {
  const mq = window.matchMedia?.('(prefers-color-scheme: dark)')
  if (!mq) return () => {}
  const onChange = () => themePref() === 'system' && applyTheme('system')
  mq.addEventListener('change', onChange)
  return () => mq.removeEventListener('change', onChange)
}
