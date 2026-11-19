import { describe, expect, it } from 'vitest'
import { analyticsEnabled, anonymizeUrl, beforeSend } from '../src/lib/analytics'
import { logModel } from '../functions/core.js'

describe('방문 통계', () => {
  it('배포 주소의 실제 빌드에서만 켠다 (내 PC · 개발 서버는 끔)', () => {
    expect(analyticsEnabled(true, 'sasu-eight.vercel.app')).toBe(true)
    expect(analyticsEnabled(true, 'localhost')).toBe(false)
    expect(analyticsEnabled(true, '127.0.0.1')).toBe(false)
    expect(analyticsEnabled(false, 'sasu-eight.vercel.app')).toBe(false)
  })

  it('대화 · 방 id 와 검색어 · # 은 지우고 보낸다', () => {
    const o = 'https://sasu-eight.vercel.app'
    expect(anonymizeUrl(`${o}/c/9f2a-77bc?x=1#top`)).toBe(`${o}/c/:id`)
    expect(anonymizeUrl(`${o}/room/abc123/edit`)).toBe(`${o}/room/:id/edit`)
    expect(anonymizeUrl(`${o}/room/new`)).toBe(`${o}/room/new`)
    expect(anonymizeUrl(`${o}/settings`)).toBe(`${o}/settings`)
    expect(beforeSend({ type: 'pageview', url: `${o}/c/xyz` })).toEqual({ type: 'pageview', url: `${o}/c/:id` })
  })
})

describe('중계 서버 기록', () => {
  it('모델 이름 모양만 남기고 다른 값은 - 로', () => {
    expect(logModel('gpt-5.4-mini')).toBe('gpt-5.4-mini')
    expect(logModel('claude-sonnet-4')).toBe('claude-sonnet-4')
    expect(logModel('a b\nFAKE LOG')).toBe('-')
    expect(logModel(undefined)).toBe('-')
    expect(logModel('x'.repeat(41))).toBe('-')
  })
})
