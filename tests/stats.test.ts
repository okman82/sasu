import { describe, expect, it } from 'vitest'
import { dayStart, formatMinutes, frequentPrompts, studyStats, suggestedTopics, type StatMessage } from '../src/lib/stats'

const now = new Date(2026, 10, 20, 15, 0).getTime() // 2026-11-20 (금) 15:00
const MIN = 60_000
const DAY = 86_400_000
const ask = (conversationId: string, at: number, content = '질문', request?: 'hint'): StatMessage => ({ conversationId, role: 'user', content, createdAt: at, request })

describe('학습 통계', () => {
  it('연속 학습 · 7일 막대 · 힌트 버튼은 질문에서 뺀다', () => {
    const msgs = [
      ask('a', now - 10 * MIN),
      ask('a', now - 5 * MIN),
      ask('a', now - 4 * MIN, '[힌트 요청]', 'hint'),
      ask('b', now - DAY),
      ask('c', now - 2 * DAY),
      ask('d', now - 5 * DAY),
      { conversationId: 'a', role: 'assistant' as const, content: '답', createdAt: now - 9 * MIN },
    ]
    const s = studyStats(msgs, [{ id: 'a', mode: 'learn' }, { id: 'b', mode: 'learn' }, { id: 'c', mode: 'quick' }], now)
    expect(s.questions).toBe(5)
    expect(s.streak).toBe(3) // 오늘 · 어제 · 그제
    expect(s.week).toHaveLength(7)
    expect(s.week[6]).toEqual({ day: dayStart(now), count: 2 })
    expect(s.activeDays).toBe(4)
    expect(s.weekQuestions).toBe(5)
    expect(s.topMode).toBe('learn')
    // a: 2분 + (5분 + 2분) = 9분, b · c · d: 2분씩
    expect(s.minutes).toBe(15)
  })

  it('오늘 아직 안 했어도 어제까지 이어졌으면 연속으로 센다', () => {
    const s = studyStats([ask('a', now - DAY), ask('a', now - 2 * DAY)], [], now)
    expect(s.streak).toBe(2)
    expect(studyStats([ask('a', now - 3 * DAY)], [], now).streak).toBe(0)
  })

  it('30분 넘게 쉬면 공부 시간을 끊는다', () => {
    const s = studyStats([ask('a', now - 120 * MIN), ask('a', now)], [], now)
    expect(s.minutes).toBe(4)
  })

  it('자주 쓰는 질문: 같은 첫 줄을 모으고, 없으면 최근 질문', () => {
    const msgs = [ask('a', now - 3, '오늘 배운 거 요약해 줘'), ask('b', now - 2, '오늘 배운 거   요약해 줘\n추가'), ask('c', now - 1, 'nginx 502?')]
    expect(frequentPrompts(msgs)).toEqual([
      { text: '오늘 배운 거 요약해 줘', count: 2 },
      { text: 'nginx 502?', count: 1 },
    ])
    expect(frequentPrompts([])).toEqual([])
  })

  it('시간 표시 · 추천 주제', () => {
    expect(formatMinutes(45)).toBe('45분')
    expect(formatMinutes(120)).toBe('2시간')
    expect(formatMinutes(135)).toBe('2시간 15분')
    const t = suggestedTopics(now)
    expect(new Set(t).size).toBe(4)
  })
})
