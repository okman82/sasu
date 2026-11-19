import { describe, expect, it } from 'vitest'
import { kstDay, visitStore, visits } from '../functions/visits.js'
import { handleApi } from '../functions/core.js'

const ENV = { KV_REST_API_URL: 'https://example-store.upstash.io/', KV_REST_API_TOKEN: 'test-token' }

// Upstash REST 를 흉내 내는 가짜 저장소
function fakeStore() {
  const data = new Map<string, number>()
  const calls: { url: string; auth: string; body: string[][] }[] = []
  const fetchImpl = async (url: string, init: RequestInit) => {
    const body = JSON.parse(String(init.body)) as string[][]
    calls.push({ url, auth: String((init.headers as Record<string, string>).authorization), body })
    const out = body.map(([cmd, key]) => {
      if (cmd === 'INCR') data.set(key, (data.get(key) ?? 0) + 1)
      if (cmd === 'EXPIRE') return { result: 1 }
      return { result: data.has(key) ? String(data.get(key)) : null }
    })
    return new Response(JSON.stringify(out), { status: 200 })
  }
  return { data, calls, fetchImpl: fetchImpl as unknown as typeof fetch }
}

describe('방문자 수', () => {
  it('한국 시간 기준으로 날짜를 나눈다', () => {
    expect(kstDay(Date.UTC(2026, 10, 19, 14, 59))).toBe('2026-11-19') // 23:59 KST
    expect(kstDay(Date.UTC(2026, 10, 19, 15, 0))).toBe('2026-11-20') // 00:00 KST
  })

  it('저장소가 없으면 꺼진 것으로 알려 준다 (화면은 숨김)', async () => {
    expect(visitStore({})).toBeNull()
    const r = await visits({ count: true, env: {} })
    expect(r.body).toEqual({ enabled: false })
  })

  it('처음 방문은 오늘 · 누적을 1씩 올리고, 다시 열면 읽기만 한다', async () => {
    const s = fakeStore()
    const now = Date.UTC(2026, 10, 19, 3, 0)
    const a = await visits({ count: true, env: ENV, fetchImpl: s.fetchImpl, now })
    const b = await visits({ count: true, env: ENV, fetchImpl: s.fetchImpl, now })
    const c = await visits({ count: false, env: ENV, fetchImpl: s.fetchImpl, now })
    expect(a.body).toMatchObject({ enabled: true, today: 1, total: 1, day: '2026-11-19' })
    expect(b.body).toMatchObject({ today: 2, total: 2 })
    expect(c.body).toMatchObject({ today: 2, total: 2 })
    expect(s.calls[0].url).toBe('https://example-store.upstash.io/pipeline')
    expect(s.calls[0].auth).toBe('Bearer test-token')
    expect(s.calls[0].body).toContainEqual(['EXPIRE', 'sasu:visits:day:2026-11-19', String(60 * 60 * 24 * 40)])
    expect(s.calls[2].body.every(([cmd]) => cmd === 'GET')).toBe(true)
  })

  it('저장소 오류는 숨김으로 처리하고 앱을 막지 않는다', async () => {
    const broken = (async () => new Response('down', { status: 500 })) as unknown as typeof fetch
    const r = await visits({ count: true, env: ENV, fetchImpl: broken })
    expect(r.body).toEqual({ enabled: false })
  })

  it('중계 서버 /api/visit 은 키 없이 되고, 숫자 말고는 받지 않는다', async () => {
    const s = fakeStore()
    const r = await handleApi({ route: 'visit', method: 'POST', body: { count: true, extra: 'x' }, env: ENV, fetchImpl: s.fetchImpl })
    expect(r.status).toBe(200)
    expect(r.body).toMatchObject({ enabled: true, today: 1, total: 1 })
    expect(JSON.stringify(s.calls)).not.toContain('extra')
    const get = await handleApi({ route: 'visit', method: 'GET', body: {} })
    expect(get.status).toBe(405)
  })
})
