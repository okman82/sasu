import { describe, expect, it } from 'vitest'
import { readFileSync, readdirSync } from 'node:fs'
import { join } from 'node:path'

// 디자인 시스템 지킴이: 쓰는 토큰은 모두 정의돼 있고, 색마다 다크 값이 있고, 글자 대비가 기준을 넘는지
const tokens = readFileSync('src/styles/tokens.css', 'utf8')
const block = (selector: string) => {
  const i = tokens.indexOf(selector)
  return tokens.slice(tokens.indexOf('{', i) + 1, tokens.indexOf('\n}', i))
}
const defs = (css: string) => Object.fromEntries([...css.matchAll(/--([\w-]+):\s*([^;]+);/g)].map((m) => [m[1], m[2].trim()]))
const light = defs(block(":root[data-theme='light']"))
const dark = defs(block(":root[data-theme='dark']"))
const shared = defs(tokens.slice(tokens.lastIndexOf(':root {')))
const all = { ...light, ...dark, ...shared }

function filesUnder(dir: string, ext: RegExp): string[] {
  return readdirSync(dir, { withFileTypes: true }).flatMap((d) => (d.isDirectory() ? filesUnder(join(dir, d.name), ext) : ext.test(d.name) ? [join(dir, d.name)] : []))
}

const lum = (hex: string) => {
  const n = hex.replace('#', '')
  const [r, g, b] = [0, 2, 4].map((i) => parseInt(n.slice(i, i + 2), 16) / 255).map((c) => (c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4))
  return 0.2126 * r + 0.7152 * g + 0.0722 * b
}
const contrast = (a: string, b: string) => {
  const [x, y] = [lum(a), lum(b)].sort((p, q) => q - p)
  return (x + 0.05) / (y + 0.05)
}

describe('디자인 토큰', () => {
  it('화면 코드에서 쓰는 var(--…) 는 모두 tokens.css 에 있다', () => {
    const used = new Set<string>()
    for (const f of [...filesUnder('src', /\.(css|tsx)$/)]) {
      if (f.endsWith('tokens.css')) continue
      for (const m of readFileSync(f, 'utf8').matchAll(/var\(--([\w-]+)/g)) used.add(m[1])
    }
    const missing = [...used].filter((v) => !(v in all))
    expect(missing).toEqual([])
  })

  it('라이트에 있는 색 토큰은 다크에도 있다', () => {
    expect(Object.keys(light).filter((k) => !(k in dark))).toEqual([])
  })

  it('글자 대비가 WCAG AA(4.5:1)를 넘는다 — 라이트 · 다크 모두', () => {
    for (const [name, t] of [['light', light], ['dark', dark]] as const) {
      for (const fg of ['ink', 'ink-soft', 'ink-mute', 'accent', 'red', 'green', 'amber']) {
        for (const bg of ['surface', 'bg', 'surface-2']) {
          const c = contrast(t[fg], t[bg])
          expect(c, `${name}: --${fg} on --${bg} = ${c.toFixed(2)}`).toBeGreaterThanOrEqual(4.5)
        }
      }
      expect(contrast(t['btn-ink'], t['btn-bg']), `${name}: 기본 버튼`).toBeGreaterThanOrEqual(4.5)
      expect(contrast(t['on-accent'], t['accent-fill']), `${name}: 강조 버튼`).toBeGreaterThanOrEqual(4.5)
      expect(contrast(t['code-ink'], t['code-bg']), `${name}: 코드`).toBeGreaterThanOrEqual(4.5)
      for (const fg of ['hero-ink', 'hero-ink-soft', 'hero-accent', 'hero-accent-2'])
        for (const bg of ['hero-base', 'hero-base-2']) expect(contrast(t[fg], t[bg]), `${name}: 첫 화면 --${fg} on --${bg}`).toBeGreaterThanOrEqual(4.5)
      for (const k of ['code-kw', 'code-str', 'code-com', 'code-num', 'code-fn']) expect(contrast(t[k], t['code-bg']), `${name}: --${k}`).toBeGreaterThanOrEqual(4.5)
    }
  })
})

describe('화면 테마 고르기', () => {
  it('저장한 값 · 시스템 설정으로 라이트/다크를 정한다', async () => {
    const store = new Map<string, string>()
    ;(globalThis as unknown as { localStorage: Pick<Storage, 'getItem' | 'setItem' | 'removeItem'> }).localStorage = {
      getItem: (k) => store.get(k) ?? null,
      setItem: (k, v) => void store.set(k, v),
      removeItem: (k) => void store.delete(k),
    }
    const { themePref, resolvedTheme, setThemePref } = await import('../src/lib/theme')
    expect(themePref()).toBe('system')
    setThemePref('dark')
    expect(themePref()).toBe('dark')
    expect(resolvedTheme()).toBe('dark')
    setThemePref('system')
    expect(store.has('sasu-theme')).toBe(false) // 시스템은 저장하지 않는다
    expect(resolvedTheme('light')).toBe('light')
  })
})
