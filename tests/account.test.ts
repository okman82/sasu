import { afterEach, describe, expect, it, vi } from 'vitest'
import { randomBytes } from 'node:crypto'
import { open, openJson, seal, sealJson, sign, unsign, newDek, wrapDek, unwrapDek } from '../functions/crypto.js'
import { memoryStore } from '../functions/store.js'
import { dispatch } from '../functions/http.js'
import { PRIVACY_VERSION } from '../functions/account.js'
import { PRIVACY_VERSION as CLIENT_PRIVACY_VERSION } from '../src/lib/privacy'

const ENV = {
  DISCORD_CLIENT_ID: '1573246408713183364',
  DISCORD_CLIENT_SECRET: 'test-secret',
  DISCORD_GUILD_ID: '1222453526727233536',
  DISCORD_ROLE_IDS: '1565276113452924929, 9999',
  DISCORD_REDIRECT_URI: 'http://localhost:5174/api/auth/callback',
  SESSION_SECRET: 'test-session-secret',
  KEY_ENCRYPTION_KEY: randomBytes(32).toString('base64'),
}
const ROLE = '1565276113452924929'
const GOOD_KEY = 'sk-good-' + 'x'.repeat(30)

// 가짜 디스코드 · Codyssey
function fakeFetch({ roles = [ROLE], member = true, discordId = 'd-100', name = '옥경만' } = {}) {
  const calls: { url: string; init?: RequestInit }[] = []
  const f = async (url: string, init?: RequestInit) => {
    calls.push({ url, init })
    const json = (o: unknown, status = 200) => new Response(JSON.stringify(o), { status, headers: { 'content-type': 'application/json' } })
    if (url.endsWith('/oauth2/token')) return json({ access_token: 'discord-token', token_type: 'Bearer' })
    if (url.endsWith('/users/@me')) return json({ id: discordId, username: 'okman82', global_name: name, avatar: null })
    if (url.includes('/users/@me/guilds/')) return member ? json({ roles, nick: null }) : json({ message: 'Unknown Guild', code: 10004 }, 404)
    if (url.startsWith('https://copa.codyssey.kr/v1/models')) {
      const auth = String((init?.headers as Record<string, string>)?.authorization ?? '')
      return auth === `Bearer ${GOOD_KEY}` ? json({ data: [] }) : json({ error: { code: 'authentication_failed' } }, 401)
    }
    return json({ error: 'unexpected ' + url }, 500)
  }
  return { f: f as unknown as typeof fetch, calls }
}

const cookieValue = (setCookie: string[] | undefined, name: string) => {
  const c = (setCookie ?? []).find((s) => s.startsWith(name + '='))
  return c ? decodeURIComponent(c.split(';')[0].slice(name.length + 1)) : undefined
}

// 로그인까지 마친 세션 쿠키를 돌려준다
async function login(store = memoryStore(), opts = {}) {
  const { f } = fakeFetch(opts)
  const start = await dispatch({ route: 'auth/login', method: 'GET', query: { consent: PRIVACY_VERSION }, env: ENV, store, fetchImpl: f })
  const location = new URL(start.headers!.location as string)
  const oauth = cookieValue(start.headers!['set-cookie'] as string[], 'sasu_oauth')!
  const cb = await dispatch({
    route: 'auth/callback',
    method: 'GET',
    query: { code: 'abc', state: location.searchParams.get('state')! },
    headers: { cookie: `sasu_oauth=${encodeURIComponent(oauth)}` },
    env: ENV,
    store,
    fetchImpl: f,
  })
  const sid = cookieValue(cb.headers!['set-cookie'] as string[], 'sasu_sid')
  return { cb, sid, store, cookie: sid ? `sasu_sid=${encodeURIComponent(sid)}` : '', f }
}

afterEach(() => vi.restoreAllMocks())

describe('v2 암호화 (crypto.js)', () => {
  it('봉투 암호화: DEK 를 KEK 로 잠그고, 내용은 DEK 로. AAD 가 다르면 풀리지 않는다', () => {
    const kek = randomBytes(32)
    const dek = newDek()
    const wrapped = wrapDek(dek, kek, 'u1')
    expect(unwrapDek(wrapped, kek, 'u1').equals(dek)).toBe(true)
    expect(() => unwrapDek(wrapped, kek, 'u2')).toThrow() // 다른 사람의 열쇠로 바꿔치기 못 함
    const ct = seal(Buffer.from('비밀'), dek, 'key:u1')
    expect(ct.startsWith('v1.')).toBe(true)
    expect(open(ct, dek, 'key:u1').toString()).toBe('비밀')
    expect(() => open(ct, dek, 'key:u2')).toThrow()
    expect(() => open(ct, randomBytes(32), 'key:u1')).toThrow()
  })

  it('기록은 압축 후 암호화되고, 같은 내용도 매번 다른 암호문', () => {
    const dek = newDek()
    const data = { title: 'TCP', text: '가'.repeat(5000) }
    const a = sealJson(data, dek, 'rec:u1:message:m1')
    const b = sealJson(data, dek, 'rec:u1:message:m1')
    expect(a).not.toBe(b)
    expect(a.length).toBeLessThan(JSON.stringify(data).length) // 압축됨
    expect(openJson(a, dek, 'rec:u1:message:m1')).toEqual(data)
    expect(() => openJson(a, dek, 'rec:u1:message:m2')).toThrow() // 다른 항목으로 옮기면 안 풀림
  })

  it('서명 쿠키는 고치면 무효', () => {
    const s = sign('abc', 'secret')
    expect(unsign(s, 'secret')).toBe('abc')
    expect(unsign(s.replace('abc', 'abd'), 'secret')).toBeNull()
    expect(unsign(s, 'other')).toBeNull()
  })
})

describe('v2 디스코드 로그인', () => {
  it('설정이 없으면 꺼져 있다 (화면은 디스코드 버튼을 숨김)', async () => {
    const r = await dispatch({ route: 'me', method: 'GET', env: {}, store: memoryStore() })
    expect(r.body).toEqual({ enabled: false })
    const go = await dispatch({ route: 'auth/login', method: 'GET', env: {}, store: memoryStore() })
    expect(go.headers!.location).toBe('/?login=off')
  })

  it('로그인 시작: PKCE · state 를 붙여 디스코드로 보내고, 범위는 identify + guilds.members.read', async () => {
    const r = await dispatch({ route: 'auth/login', method: 'GET', query: { consent: PRIVACY_VERSION }, env: ENV, store: memoryStore() })
    expect(r.status).toBe(302)
    const u = new URL(r.headers!.location as string)
    expect(u.origin + u.pathname).toBe('https://discord.com/oauth2/authorize')
    expect(u.searchParams.get('scope')).toBe('identify guilds.members.read')
    expect(u.searchParams.get('code_challenge_method')).toBe('S256')
    expect(u.searchParams.get('redirect_uri')).toBe(ENV.DISCORD_REDIRECT_URI)
    const c = (r.headers!['set-cookie'] as string[])[0]
    expect(c).toMatch(/HttpOnly/)
    expect(c).not.toMatch(/Secure/) // 내 PC(http) 에서는 Secure 없음
  })

  it('개인정보 안내에 동의하지 않으면(판이 없거나 다르면) 로그인을 시작하지 않는다', async () => {
    const none = await dispatch({ route: 'auth/login', method: 'GET', env: ENV, store: memoryStore() })
    expect(none.headers!.location).toBe('/?login=consent')
    const old = await dispatch({ route: 'auth/login', method: 'GET', query: { consent: '2000-01-01' }, env: ENV, store: memoryStore() })
    expect(old.headers!.location).toBe('/?login=consent')
    expect(CLIENT_PRIVACY_VERSION).toBe(PRIVACY_VERSION) // 화면과 서버의 안내 판이 같다
  })

  it('동의한 안내 판과 시각을 사람마다 남긴다', async () => {
    const { store } = await login()
    const user = await store.getUserByDiscord('d-100')
    const p = await store.getPrivacy(user!.id)
    expect(p!.version).toBe(PRIVACY_VERSION)
    expect(p!.at).toBeGreaterThan(Date.now() - 10_000)
  })

  it('역할이 있으면 로그인되고 세션 쿠키를 받는다', async () => {
    const { cb, sid, store, cookie } = await login()
    expect(cb.headers!.location).toBe('/?login=ok')
    expect(sid).toBeTruthy()
    const me = await dispatch({ route: 'me', method: 'GET', headers: { cookie }, env: ENV, store })
    expect(me.body).toMatchObject({ enabled: true, user: { name: '옥경만' }, hasKey: false })
  })

  it('역할이 없거나 멤버가 아니면 들어올 수 없다', async () => {
    expect((await login(memoryStore(), { roles: ['111'] })).cb.headers!.location).toBe('/?login=no_role')
    expect((await login(memoryStore(), { member: false })).cb.headers!.location).toBe('/?login=not_member')
  })

  it('state 가 다르거나 쿠키가 없으면 거절 (위조된 돌아오기)', async () => {
    const store = memoryStore()
    const r = await dispatch({ route: 'auth/callback', method: 'GET', query: { code: 'x', state: 'forged' }, headers: {}, env: ENV, store, fetchImpl: fakeFetch().f })
    expect(r.headers!.location).toBe('/?login=expired')
  })

  it('로그아웃하면 그 세션은 더 쓸 수 없다', async () => {
    const { store, cookie } = await login()
    const out = await dispatch({ route: 'auth/logout', method: 'POST', headers: { cookie, 'content-type': 'application/json' }, env: ENV, store })
    expect(out.status).toBe(200)
    const me = await dispatch({ route: 'me', method: 'GET', headers: { cookie }, env: ENV, store })
    expect(me.body).toMatchObject({ user: null })
  })
})

describe('v2 서버에 저장하는 API 키', () => {
  it('로그인해야 저장할 수 있고, JSON 요청만 받는다', async () => {
    const store = memoryStore()
    const r = await dispatch({ route: 'key', method: 'POST', body: { key: GOOD_KEY }, headers: { 'content-type': 'application/json' }, env: ENV, store })
    expect(r.status).toBe(401)
    const { cookie } = await login(store)
    const form = await dispatch({ route: 'key', method: 'POST', body: { key: GOOD_KEY }, headers: { cookie, 'content-type': 'application/x-www-form-urlencoded' }, env: ENV, store })
    expect(form.status).toBe(415)
  })

  it('Codyssey 가 받는 키만 저장하고, 저장값은 암호문 (원문 · 힌트 외에는 없음)', async () => {
    const { store, cookie, f } = await login()
    const h = { cookie, 'content-type': 'application/json' }
    const bad = await dispatch({ route: 'key', method: 'POST', body: { key: 'sk-wrong-' + 'y'.repeat(30) }, headers: h, env: ENV, store, fetchImpl: f })
    expect(bad).toMatchObject({ status: 401, body: { error: 'bad_key' } })
    const ok = await dispatch({ route: 'key', method: 'POST', body: { key: GOOD_KEY }, headers: h, env: ENV, store, fetchImpl: f })
    expect(ok.body).toMatchObject({ ok: true, keyHint: '…xxxx' })
    const user = await store.getUserByDiscord('d-100')
    const saved = await store.getKey(user!.id)
    expect(saved!.keyCt).not.toContain(GOOD_KEY)
    const me = await dispatch({ route: 'me', method: 'GET', headers: { cookie }, env: ENV, store })
    expect(me.body).toMatchObject({ hasKey: true, keyHint: '…xxxx' })
    expect(JSON.stringify(me.body)).not.toContain(GOOD_KEY) // 화면으로 키가 내려가지 않는다
  })

  it('질문할 때 헤더 키가 없으면 세션의 저장된 키로 Codyssey 를 부른다', async () => {
    const { store, cookie, f } = await login()
    await dispatch({ route: 'key', method: 'POST', body: { key: GOOD_KEY }, headers: { cookie, 'content-type': 'application/json' }, env: ENV, store, fetchImpl: f })
    const seen: string[] = []
    vi.spyOn(globalThis, 'fetch').mockImplementation((async (_url: string, init?: RequestInit) => {
      seen.push(String((init?.headers as Record<string, string>)?.authorization))
      return new Response(JSON.stringify({ choices: [{ message: { content: '안녕' } }], usage: { total_tokens: 3 } }), { status: 200 })
    }) as unknown as typeof fetch)
    const r = await dispatch({ route: 'chat', method: 'POST', body: { model: 'gpt-5.4-mini', messages: [{ role: 'user', content: 'hi' }] }, headers: { cookie }, env: ENV, store })
    expect(r.status).toBe(200)
    expect(seen).toEqual([`Bearer ${GOOD_KEY}`])
  })

  it('Codyssey 가 저장된 키를 거절하면 서버의 키를 지운다', async () => {
    const { store, cookie, f } = await login()
    await dispatch({ route: 'key', method: 'POST', body: { key: GOOD_KEY }, headers: { cookie, 'content-type': 'application/json' }, env: ENV, store, fetchImpl: f })
    vi.spyOn(globalThis, 'fetch').mockImplementation((async () => new Response(JSON.stringify({ error: { code: 'authentication_failed', type: 'authentication_error' } }), { status: 401 })) as unknown as typeof fetch)
    const r = await dispatch({ route: 'chat', method: 'POST', body: { model: 'gpt-5.4-mini', messages: [{ role: 'user', content: 'hi' }] }, headers: { cookie }, env: ENV, store })
    expect(r.body).toMatchObject({ error: 'bad_key', stored: true })
    const me = await dispatch({ route: 'me', method: 'GET', headers: { cookie }, env: ENV, store })
    expect(me.body).toMatchObject({ hasKey: false })
  })
})

describe('v2 기록 동기화', () => {
  const push = (store: ReturnType<typeof memoryStore>, cookie: string, records: unknown[]) =>
    dispatch({ route: 'sync/push', method: 'POST', body: { records }, headers: { cookie, 'content-type': 'application/json' }, env: ENV, store })
  const pull = (store: ReturnType<typeof memoryStore>, cookie: string, since = 0) =>
    dispatch({ route: 'sync/pull', method: 'GET', query: { since: String(since) }, headers: { cookie }, env: ENV, store })

  it('올린 기록을 다른 기기에서 받는다 (서버에는 암호문만)', async () => {
    const { store, cookie } = await login()
    const r = await push(store, cookie, [
      { kind: 'conversation', id: 'c1', updatedAt: 1000, data: { title: 'TCP 3-way' } },
      { kind: 'message', id: 'm1', updatedAt: 1001, data: { conversationId: 'c1', content: '핸드셰이크가 뭐야?' } },
    ])
    expect(r.body).toMatchObject({ ok: true, accepted: 2 })
    const user = await store.getUserByDiscord('d-100')
    const raw = await store.pullRecords(user!.id, 0, 10)
    expect(raw.map((x) => x.payload).join('')).not.toContain('핸드셰이크')
    const got = await pull(store, cookie)
    expect(got.body.records.map((x: { id: string }) => x.id)).toEqual(['c1', 'm1'])
    expect(got.body.records[1].data.content).toBe('핸드셰이크가 뭐야?')
    const again = await pull(store, cookie, got.body.seq)
    expect(again.body.records).toEqual([]) // 받은 뒤로 바뀐 것만
  })

  it('마지막에 바꾼 쪽이 이기고, 지운 항목은 지움 표시로 전파', async () => {
    const { store, cookie } = await login()
    await push(store, cookie, [{ kind: 'note', id: 'n1', updatedAt: 2000, data: { text: '새것' } }])
    await push(store, cookie, [{ kind: 'note', id: 'n1', updatedAt: 1500, data: { text: '옛것' } }]) // 늦게 도착한 옛 변경
    let got = await pull(store, cookie)
    expect(got.body.records[0].data.text).toBe('새것')
    await push(store, cookie, [{ kind: 'note', id: 'n1', updatedAt: 3000, deleted: true }])
    got = await pull(store, cookie)
    expect(got.body.records[0]).toMatchObject({ id: 'n1', deleted: true, data: null })
  })

  it('다른 사람의 기록은 보이지 않는다', async () => {
    const store = memoryStore()
    const a = await login(store, { discordId: 'd-A' })
    const b = await login(store, { discordId: 'd-B' })
    await push(store, a.cookie, [{ kind: 'room', id: 'r1', updatedAt: 1, data: { subject: 'A 의 방' } }])
    expect((await pull(store, b.cookie)).body.records).toEqual([])
  })

  it('이상한 항목 · 너무 많은 양은 거절', async () => {
    const { store, cookie } = await login()
    expect((await push(store, cookie, [{ kind: 'evil', id: 'x', updatedAt: 1, data: {} }])).status).toBe(400)
    expect((await push(store, cookie, [{ kind: 'note', id: '../x', updatedAt: 1, data: {} }])).status).toBe(400)
    expect((await push(store, cookie, Array.from({ length: 201 }, (_, i) => ({ kind: 'note', id: `n${i}`, updatedAt: 1, data: {} })))).status).toBe(400)
    expect((await push(store, cookie, [{ kind: 'message', id: 'big', updatedAt: 1, data: { t: 'x'.repeat(2_000_001) } }])).status).toBe(413)
  })

  it('탈퇴하면 키 · 기록 · 세션이 모두 지워진다', async () => {
    const { store, cookie } = await login()
    await push(store, cookie, [{ kind: 'note', id: 'n1', updatedAt: 1, data: { text: 'x' } }])
    const r = await dispatch({ route: 'account', method: 'DELETE', headers: { cookie, 'content-type': 'application/json' }, env: ENV, store })
    expect(r.status).toBe(200)
    expect(await store.getUserByDiscord('d-100')).toBeNull()
    expect((await dispatch({ route: 'me', method: 'GET', headers: { cookie }, env: ENV, store })).body).toMatchObject({ user: null })
  })
})
