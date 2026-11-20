import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { classifyUpstreamError, handleApi, validKeyShape } from '../functions/core.js'
import { syncedUsage } from '../src/lib/usage'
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

describe('Codyssey 오류 나누기', () => {
  it('잘못된 키(확인된 모양) → bad_key', () => {
    expect(classifyUpstreamError(401, { error: { message: 'Authentication is required.', type: 'authentication_error', code: 'authentication_failed' } })).toEqual({
      status: 401,
      body: { error: 'bad_key' },
    })
  })

  it('권한 없음(확인된 모양) → scope_denied (키를 지우지 않는다)', () => {
    const r = classifyUpstreamError(403, { code: 403, message: 'FORBIDDEN', errors: { code: 'public_api_scope_denied', message: '요청 권한이 없습니다.' } })
    expect(r.status).toBe(403)
    expect(r.body.error).toBe('scope_denied')
  })

  it('기관에 AI 회사 키가 없음 (Codyssey 매뉴얼 8장: 403 "Provider credentials are unavailable" · 503) → provider_unavailable', () => {
    const a = classifyUpstreamError(403, { error: { message: 'Provider credentials are unavailable' } })
    expect(a.status).toBe(503)
    expect(a.body.error).toBe('provider_unavailable')
    expect(classifyUpstreamError(503, {}).body.error).toBe('provider_unavailable')
    // 일반 권한 없음은 그대로 scope_denied
    expect(classifyUpstreamError(403, { errors: { code: 'public_api_scope_denied' } }).body.error).toBe('scope_denied')
  })

  it('한도 소진으로 보이는 응답 → quota_exceeded (402)', () => {
    expect(classifyUpstreamError(429, { error: { message: 'You exceeded your current quota' } }).body.error).toBe('quota_exceeded')
    expect(classifyUpstreamError(402, {}).body.error).toBe('quota_exceeded')
    expect(classifyUpstreamError(400, { errors: { code: 'token_limit', message: '토큰 한도를 초과했습니다.' } }).body.error).toBe('quota_exceeded')
    expect(classifyUpstreamError(403, { errors: { code: 'x', message: '사용 가능한 토큰이 부족합니다.' } }).body.error).toBe('quota_exceeded')
  })

  it('속도 제한은 한도 소진과 따로', () => {
    expect(classifyUpstreamError(429, { error: { message: 'Rate limit reached, slow down' } }).body.error).toBe('upstream_rate_limited')
  })

  it('채팅에서 한도 소진이 오면 402 로 바꿔 돌려준다', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => new Response(JSON.stringify({ error: { message: 'quota exceeded for this key' } }), { status: 429 })))
    const r = await handleApi({ route: 'chat', method: 'POST', body: chatBody, userKey: USER_KEY, ip: 'q' })
    expect(r).toEqual({ status: 402, body: { error: 'quota_exceeded', detail: 'quota exceeded for this key' } })
  })
})

describe('이번 달 사용량 (콘솔 숫자로 맞추기)', () => {
  const rows = [
    { at: 100, charged: 500 },
    { at: 200, charged: 300 },
    { at: 300, charged: 200 },
  ]
  it('맞춘 적이 없으면 이 기기 합계', () => {
    expect(syncedUsage(rows, undefined, '2026-11')).toBe(1000)
  })
  it('맞춘 뒤에는 콘솔 숫자 + 그 뒤로 쓴 양', () => {
    expect(syncedUsage(rows, { month: '2026-11', value: 256_001, at: 150 }, '2026-11')).toBe(256_501)
  })
  it('지난달에 맞춘 숫자는 쓰지 않는다', () => {
    expect(syncedUsage(rows, { month: '2026-10', value: 900_000, at: 150 }, '2026-11')).toBe(1000)
  })
})

describe('요청 크기', () => {
  it('8,000자가 넘는 질문도 중계한다', async () => {
    const body = { ...chatBody, messages: [{ role: 'user', content: '가'.repeat(100_000) }] }
    expect((await handleApi({ route: 'chat', method: 'POST', body, userKey: USER_KEY, ip: 's1' })).status).toBe(200)
  })
  it('100만 자가 넘으면 Codyssey 로 보내지 않는다', async () => {
    const body = { ...chatBody, messages: [{ role: 'user', content: '가'.repeat(1_000_001) }] }
    expect(await handleApi({ route: 'chat', method: 'POST', body, userKey: USER_KEY, ip: 's2' })).toEqual({ status: 413, body: { error: 'too_long' } })
    expect(calls).toHaveLength(0)
  })
})

describe('스트리밍 답 (P3)', () => {
  const sse = 'data:{"choices":[{"delta":{"content":"안"}}]}\n\ndata:{"choices":[{"delta":{"content":"녕"}}]}\n\ndata:{"choices":[],"usage":{"total_tokens":21}}\n\ndata: [DONE]\n\n'
  it('stream:true 면 Codyssey SSE 를 그대로 흘려보내고, 토큰 수만 기록한다', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(async (_url: string, init: RequestInit) => {
        calls.push({ url: _url, auth: new Headers(init.headers).get('authorization'), body: init.body as string })
        return new Response(sse, { status: 200, headers: { 'content-type': 'text/event-stream' } })
      }),
    )
    const r = (await handleApi({ route: 'chat', method: 'POST', body: { ...chatBody, stream: true }, userKey: USER_KEY, ip: 'st1' })) as { status: number; stream?: ReadableStream<Uint8Array>; headers?: Record<string, string> }
    expect(r.status).toBe(200)
    expect(r.headers?.['content-type']).toMatch(/text\/event-stream/)
    const sent = JSON.parse(calls[0].body!)
    expect(sent).toMatchObject({ stream: true, stream_options: { include_usage: true }, model: 'gpt-5.4-mini' })
    const text = await new Response(r.stream).text()
    expect(text).toBe(sse)
    expect(logs.at(-1)).toBe('POST /v1/chat/completions 200 gpt-5.4-mini 21 stream')
    expect(logs.join(' ')).not.toMatch(/안|녕/)
  })

  it('오류는 스트림 전에 JSON 으로 나눈다 · 스트림을 못 받으면 평소 답으로', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => new Response('{"error":{"code":"authentication_failed"}}', { status: 401 })))
    expect(await handleApi({ route: 'chat', method: 'POST', body: { ...chatBody, stream: true }, userKey: USER_KEY, ip: 'st2' })).toEqual({ status: 401, body: { error: 'bad_key' } })
    vi.stubGlobal('fetch', vi.fn(async () => new Response('{"choices":[{"message":{"content":"hi"}}]}', { status: 200, headers: { 'content-type': 'application/json' } })))
    const r = await handleApi({ route: 'chat', method: 'POST', body: { ...chatBody, stream: true }, userKey: USER_KEY, ip: 'st3' })
    expect(r).toEqual({ status: 200, body: { choices: [{ message: { content: 'hi' } }] } })
  })
})
