import { describe, expect, it } from 'vitest'
import { readFileSync } from 'node:fs'
import { withTimeout } from '../src/lib/timeout'

// 배포 뒤 휴대폰에서 검은 화면이 오래 이어지던 문제(2026-11-21) 지킴이
describe('앱 여는 과정', () => {
  it('오래 걸리는 일은 정한 시간 뒤 대신 값으로 넘어간다 · 실패해도 멈추지 않는다', async () => {
    const never = new Promise<string>(() => {})
    const t0 = Date.now()
    expect(await withTimeout(never, 50, 'fallback')).toBe('fallback')
    expect(Date.now() - t0).toBeLessThan(500)
    expect(await withTimeout(Promise.resolve('ok'), 1000, 'fallback')).toBe('ok')
    expect(await withTimeout(Promise.reject(new Error('x')), 1000, 'fallback')).toBe('fallback')
  })

  it('첫 화면은 로그인 확인 · 저장된 키를 시간 제한을 두고 기다린다', () => {
    const access = readFileSync('src/lib/access.ts', 'utf8')
    expect(access).toMatch(/withTimeout\(key, \d+, null\)/)
    expect(access).toMatch(/withTimeout\(me, wasSignedIn\(\) \? \d+ : \d+, currentMe\(\)\)/) // 로그인해 있던 브라우저는 더 기다린다
    expect(readFileSync('src/lib/install.ts', 'utf8')).not.toContain('location.reload()') // 새 버전이 와도 화면을 저절로 다시 열지 않는다
    expect(readFileSync('src/components/AccessGate.tsx', 'utf8')).toContain('AUTH_CHANGED')
  })

  it('서비스 워커는 배포마다 바뀌고(빌드 번호) 예전 저장본을 지운다', () => {
    const sw = readFileSync('public/sw.js', 'utf8')
    expect(sw).toContain("const BUILD = '__BUILD_ID__'")
    expect(sw).toContain('caches.delete')
    expect(sw.match(/cleanOld\(\)/g)?.length).toBeGreaterThanOrEqual(2) // 켜질 때 + 화면을 열 때마다 예전 저장본을 지운다
    expect(sw).toMatch(/fetch\(req, \{ cache: 'no-store' \}\)/)
    expect(readFileSync('vite.config.ts', 'utf8')).toContain("replace('__BUILD_ID__'")
    const vercel = JSON.parse(readFileSync('vercel.json', 'utf8')) as { headers: { source: string; headers: { key: string; value: string }[] }[] }
    const html = vercel.headers.find((h) => h.source === '/((?!api/|assets/|icons/).*)')
    expect(html?.headers).toContainEqual({ key: 'Cache-Control', value: 'no-cache' })
  })

  it('뜨기 전 안내 · 지킴이 · 화면 오류 안내가 있다 (검은 화면 대신 버튼)', () => {
    const index = readFileSync('index.html', 'utf8')
    expect(index).toContain('<script src="/boot-guard.js"></script>')
    expect(index).toContain('data-boot="reset"')
    // 로딩 화면: 같은 주소 스크립트(CSP), 0.4초 뒤에만 보이고, 앱이 그리면 · 도움말이 뜨면 걷는다
    expect(index).toContain('<script src="/sasu-loader.js"></script>')
    const loader = readFileSync('public/sasu-loader.js', 'utf8')
    expect(loader).toContain('window.SasuLoader = {show,hide}')
    expect(loader).toContain("prefers-reduced-motion")
    expect(loader).toContain('if (!window.__sasuBooted')
    expect(loader).toMatch(/\}, 400\)\s*$/)
    expect(readFileSync('src/main.tsx', 'utf8')).toContain('SasuLoader?.hide()')
    const guard = readFileSync('public/boot-guard.js', 'utf8')
    expect(guard).toContain('window.SasuLoader.hide()')
    expect(guard).toContain('__sasuBooted')
    expect(guard).not.toMatch(/indexedDB|localStorage\.clear/) // 키 · 기록은 지우지 않는다
    const main = readFileSync('src/main.tsx', 'utf8')
    expect(main).toContain('<BootErrorBoundary>')
    expect(main).toContain('__sasuBooted = true')
  })
})
