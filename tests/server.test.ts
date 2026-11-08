import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { handleApi, validKeyShape } from '../functions/core.js'
import { keyHint, newDeviceKey, seal, unseal } from '../src/lib/keyring'

const USER_KEY = 'cdy-test-PERSONAL-key-0123456789abcdef'

let calls: { url: string; auth: string | null; body: string | undefined }[] = []
let logs: string[] = []

beforeEach(() => {
  calls = []
  logs = []
  vi.stubGlobal(
    'fetch',
    vi.fn(async (url: string, init: RequestInit) => {
      const auth = new Headers(init.headers).get('authorization')
      calls.push({ url, auth, body: init.body as string | undefined })
      if (auth !== `Bearer ${USER_KEY}`) return new Response('{"error":"unauthorized"}', { status: 401 })
      if (url.endsWith('/v1/models')) return new Response(JSON.stringify({ data: [{ id: 'gpt-5.4-mini' }, { id: 'gpt-5.5' }] }), { status: 200 })
      return new Response(JSON.stringify({ choices: [{ message: { content: 'hi' } }], usage: { total_tokens: 12 } }), { status: 200 })
    }),
  )
  vi.spyOn(console, 'log').mockImplementation((...args: unknown[]) => {
    logs.push(args.map(String).join(' '))
  })
})

afterEach(() => {
  vi.unstubAllGlobals()
  vi.restoreAllMocks()
})

const chatBody = { model: 'gpt-5.4-mini', messages: [{ role: 'user', content: '안녕' }], max_completion_tokens: 100 }

describe('중계 서버 (내 API 키로만)', () => {
  it('키 확인: 모델 목록으로 확인하고 토큰을 쓰지 않는다', async () => {
    const ok = await handleApi({ route: 'verify', method: 'POST', body: { key: USER_KEY }, ip: 'a' })
    expect(ok).toEqual({ status: 200, body: { ok: true } })
    expect(calls).toHaveLength(1)
    expect(calls[0].url).toMatch(/\/v1\/models$/)
    const bad = await handleApi({ route: 'verify', method: 'POST', body: { key: 'cdy-wrong-key-000000000000' }, ip: 'b' })
    expect(bad).toEqual({ status: 401, body: { error: 'bad_key' } })
  })

  it('채팅: 헤더로 온 개인 키로 Codyssey 에 보낸다', async () => {
    const r = await handleApi({ route: 'chat', method: 'POST', body: chatBody, userKey: USER_KEY, ip: 'c' })
    expect(r.status).toBe(200)
    expect(calls[0].auth).toBe(`Bearer ${USER_KEY}`)
    expect(calls[0].body).not.toContain(USER_KEY) // 본문에도 키를 싣지 않는다
  })

  it('키가 없으면 거절한다 (이용 코드 · 공용 키는 없다)', async () => {
    const r = await handleApi({ route: 'chat', method: 'POST', body: chatBody, ip: 'd' })
    expect(r).toEqual({ status: 401, body: { error: 'no_key' } })
    expect(calls).toHaveLength(0)
  })

  it('서버 기록(console.log)에 키가 남지 않는다', async () => {
    await handleApi({ route: 'verify', method: 'POST', body: { key: USER_KEY }, ip: 'e' })
    await handleApi({ route: 'chat', method: 'POST', body: chatBody, userKey: USER_KEY, ip: 'e' })
    await handleApi({ route: 'models', method: 'POST', body: {}, userKey: USER_KEY, ip: 'e' })
    expect(logs.length).toBeGreaterThan(0)
    for (const line of logs) expect(line).not.toContain(USER_KEY.slice(4, 20))
  })

  it('비싼 모델도 쓸 수 있고, 정보표에 없는 모델은 막는다', async () => {
    expect((await handleApi({ route: 'chat', method: 'POST', body: { ...chatBody, model: 'gpt-5.5' }, userKey: USER_KEY, ip: 'f' })).status).toBe(200)
    const odd = await handleApi({ route: 'chat', method: 'POST', body: { ...chatBody, model: 'gpt-9-ultra' }, userKey: USER_KEY, ip: 'f' })
    expect(odd).toEqual({ status: 400, body: { error: 'model_not_allowed' } })
    const m = await handleApi({ route: 'models', method: 'POST', body: {}, userKey: USER_KEY, ip: 'f' })
    expect(m.body.locked).toEqual([])
  })

  it('키 모양이 이상하면 Codyssey 에 보내지도 않는다', async () => {
    const r = await handleApi({ route: 'chat', method: 'POST', body: chatBody, userKey: 'short', ip: 'g' })
    expect(r).toEqual({ status: 400, body: { error: 'bad_key_shape' } })
    expect(calls).toHaveLength(0)
    expect(validKeyShape('has space in key 1234567890')).toBe(false)
  })

  it('한 곳에서 분당 60번이 넘으면 잠깐 막는다', async () => {
    for (let i = 0; i < 60; i++) await handleApi({ route: 'chat', method: 'POST', body: chatBody, userKey: USER_KEY, ip: 'h' })
    const r = await handleApi({ route: 'chat', method: 'POST', body: chatBody, userKey: USER_KEY, ip: 'h' })
    expect(r).toEqual({ status: 429, body: { error: 'rate_limited' } })
  })
})

describe('브라우저 키 보관', () => {
  it('기기 열쇠로 잠그면 원문이 보이지 않고, 같은 열쇠로만 풀린다', async () => {
    const deviceKey = await newDeviceKey()
    const sealed = await seal(USER_KEY, deviceKey)
    expect(new TextDecoder().decode(sealed.data)).not.toContain('PERSONAL')
    expect(sealed.hint).toBe('cdy-…ef')
    expect(await unseal(sealed, deviceKey)).toBe(USER_KEY)
    await expect(unseal(sealed, await newDeviceKey())).rejects.toBeTruthy()
  })

  it('기기 열쇠는 꺼낼 수 없다 (non-extractable)', async () => {
    const deviceKey = await newDeviceKey()
    expect(deviceKey.extractable).toBe(false)
    await expect(crypto.subtle.exportKey('raw', deviceKey)).rejects.toBeTruthy()
  })

  it('화면 표시는 앞 4자 · 뒤 2자만', () => {
    expect(keyHint('abcd1234567890xy')).toBe('abcd…xy')
    expect(keyHint('short')).toBe('****')
  })
})
