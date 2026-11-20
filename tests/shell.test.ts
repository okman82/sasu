import { describe, expect, it } from 'vitest'
import { readFileSync } from 'node:fs'
import { groupByDay } from '../src/components/ConvCards'
import { MODES, starters } from '../src/lib/modes'
import { systemPrompt } from '../src/lib/prompt'
import type { ConvItem } from '../src/lib/workspace'

// UI 고도화 (P1~P5) 지킴이: 화면 구조 · 모드 · 묶기 규칙이 깨지지 않게
const now = new Date(2026, 10, 20, 15, 0).getTime()
const DAY = 86_400_000
const conv = (id: string, updatedAt: number): ConvItem => ({ id, title: id, mode: 'learn', createdAt: updatedAt, updatedAt, count: 2 })

describe('학습 기록 날짜 묶기', () => {
  it('오늘 · 어제 · 이번 주 · 이번 달 · 그 전 순서', () => {
    const groups = groupByDay([conv('a', now - 60_000), conv('b', now - DAY), conv('c', now - 3 * DAY), conv('d', now - 20 * DAY), conv('e', now - 90 * DAY)], now)
    expect(groups.map(([label, items]) => `${label}:${items.map((i) => i.id).join('')}`)).toEqual(['오늘:a', '어제:b', '이번 주:c', '이번 달:d', '그 전:e'])
  })
})

describe('학습 모드', () => {
  it('모드마다 이름 · 안내 · 규칙 · 첫 질문이 있다', () => {
    const ids = new Set<string>()
    for (const m of MODES) {
      expect(ids.has(m.id), `${m.id} 중복`).toBe(false)
      ids.add(m.id)
      expect(m.label && m.short && m.placeholder, m.id).toBeTruthy()
      expect(m.rules.startsWith('[모드:'), m.id).toBe(true)
      expect(starters(m.id).length, m.id).toBeGreaterThan(0)
      expect(systemPrompt(m.id, { level: 'junior', goal: '' }, [])).toContain(m.rules)
    }
    expect([...ids]).toEqual(expect.arrayContaining(['digest', 'exam', 'recall']))
  })

  it('시험 대비 · 요약 정리는 정답을 접어 두라고 한다 (화면이 <details> 를 접어서 보여 줌)', () => {
    for (const id of ['exam', 'digest'] as const) expect(MODES.find((m) => m.id === id)!.rules).toContain('<details>')
  })
})

describe('앱 틀', () => {
  const app = readFileSync('src/App.tsx', 'utf8')
  const sidebar = readFileSync('src/components/Sidebar.tsx', 'utf8')
  it('사이드바 메뉴마다 화면(Route)이 있다', () => {
    const links = [...sidebar.matchAll(/to: '([^']+)'/g)].map((m) => m[1])
    expect(links).toEqual(['/history', '/favorites', '/materials', '/settings'])
    for (const to of links) expect(app, to).toContain(`path="${to}"`)
  })

  it('내 메뉴에서 로그인 · 키는 그대로 첫 화면을 다시 볼 수 있다', () => {
    expect(app).toContain("'첫 화면 보기'")
    expect(app).toContain("reason: 'home'")
    expect(readFileSync('src/components/AccessGate.tsx', 'utf8')).toContain("reason === 'home'")
  })

  it('본문 건너뛰기 링크와 main 이 있고, 서랍은 Esc · 배경으로 닫힌다', () => {
    expect(app).toContain('href="#main"')
    expect(app).toContain('id="main"')
    expect(sidebar).toContain("e.key === 'Escape'")
    expect(sidebar).toContain('drawer-backdrop')
  })

  it('설정은 칸으로 나뉘고, 사용량 안내 링크(#usage)가 그 칸을 연다', () => {
    const settings = readFileSync('src/pages/Settings.tsx', 'utf8')
    const block = settings.slice(settings.indexOf('const SECTIONS'), settings.indexOf('] as const', settings.indexOf('const SECTIONS')))
    const ids = [...block.matchAll(/\{ id: '(\w+)', label:/g)].map((m) => m[1])
    expect(ids).toEqual(['general', 'models', 'usage', 'account', 'data', 'about'])
    for (const f of ['src/components/UsageBar.tsx', 'src/components/TopUpNotice.tsx']) expect(readFileSync(f, 'utf8')).toContain('/settings#usage')
  })

  it('스트리밍 중에는 글자마다 화면 읽기가 떠들지 않는다 · 중지 버튼은 없다 (멈춰도 차감은 끝까지)', () => {
    const chat = readFileSync('src/pages/Chat.tsx', 'utf8')
    expect(chat).toContain("aria-live={busy ? 'off' : 'polite'}")
    expect(chat).not.toMatch(/AbortController|abortRef/)
  })
})
