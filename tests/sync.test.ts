import 'fake-indexeddb/auto'
import { beforeAll, describe, expect, it } from 'vitest'
import { randomBytes } from 'node:crypto'
import { memoryStore } from '../functions/store.js'
import { dispatch } from '../functions/http.js'

// 브라우저 localStorage 흉내 (동의 · 받은 번호 저장용)
const ls = new Map<string, string>()
;(globalThis as unknown as { localStorage: Storage }).localStorage = {
  getItem: (k: string) => ls.get(k) ?? null,
  setItem: (k: string, v: string) => void ls.set(k, String(v)),
  removeItem: (k: string) => void ls.delete(k),
  clear: () => ls.clear(),
  key: () => null,
  length: 0,
}

const ENV = {
  DISCORD_CLIENT_ID: 'cid',
  DISCORD_CLIENT_SECRET: 'secret',
  DISCORD_GUILD_ID: 'g1',
  DISCORD_ROLE_IDS: 'r1',
  DISCORD_REDIRECT_URI: 'http://localhost:5174/api/auth/callback',
  SESSION_SECRET: 'sess',
  KEY_ENCRYPTION_KEY: randomBytes(32).toString('base64'),
}
const store = memoryStore()
let cookie = ''

// 디스코드 흉내 → 로그인 세션 쿠키 얻기
async function loginCookie() {
  const discord = (async (url: string) => {
    const json = (o: unknown) => new Response(JSON.stringify(o), { status: 200 })
    if (url.endsWith('/oauth2/token')) return json({ access_token: 't' })
    if (url.endsWith('/users/@me')) return json({ id: 'd-1', username: 'okman', global_name: '옥경만' })
    return json({ roles: ['r1'] })
  }) as unknown as typeof fetch
  const start = await dispatch({ route: 'auth/login', method: 'GET', query: { consent: '2026-11-20' }, env: ENV, store })
  const state = new URL(start.headers!.location as string).searchParams.get('state')!
  const oauth = (start.headers!['set-cookie'] as string[])[0].split(';')[0]
  const cb = await dispatch({ route: 'auth/callback', method: 'GET', query: { code: 'c', state }, headers: { cookie: oauth }, env: ENV, store, fetchImpl: discord })
  return (cb.headers!['set-cookie'] as string[]).find((c) => c.startsWith('sasu_sid='))!.split(';')[0]
}

// 화면의 fetch('/api/…') 를 실제 중계 코드(dispatch) + 메모리 저장소로 보낸다
globalThis.fetch = (async (input: string, init?: RequestInit) => {
  const url = new URL(input, 'http://localhost:5174')
  const route = url.pathname.replace(/^\/api\//, '')
  const r = await dispatch({
    route,
    method: init?.method ?? 'GET',
    query: Object.fromEntries(url.searchParams),
    body: init?.body ? JSON.parse(String(init.body)) : undefined,
    headers: { cookie, 'content-type': 'application/json' },
    env: ENV,
    store,
  })
  return new Response(r.body === undefined ? null : JSON.stringify(r.body), { status: r.status })
}) as unknown as typeof fetch

const db = await import('../src/lib/db')
const account = await import('../src/lib/account')
const sync = await import('../src/lib/sync')

const room = { id: 'r1', subject: '네트워크', unit: 'TCP', goal: '', defaultMode: 'learn' as const, createdAt: 1, updatedAt: 1 }
const conv = { id: 'c1', roomId: 'r1', title: 'TCP 3-way', mode: 'learn' as const, createdAt: 10, updatedAt: 10 }
const msg = { id: 'm1', conversationId: 'c1', role: 'user' as const, content: '핸드셰이크가 뭐야?', createdAt: 11 }

beforeAll(async () => {
  cookie = await loginCookie()
  await account.loadMe()
})

describe('v2 화면 쪽 기록 동기화 (IndexedDB ↔ /api/sync)', () => {
  it('동기화를 켜기 전에는 바뀐 항목을 적지 않는다', async () => {
    expect(account.currentMe().user?.name).toBe('옥경만')
    await db.saveRoom(room)
    await db.saveConversation(conv)
    await db.saveMessage(msg)
    await db.saveNote({ id: 'n1', roomId: 'r1', text: 'SYN → SYN/ACK → ACK', createdAt: 12, updatedAt: 12 })
    expect(await db.countOutbox()).toBe(0)
  })

  it('켜면 이 기기 기록을 모두 올리고, 서버에는 암호문만 남는다', async () => {
    await sync.enableSync(true)
    const st = await sync.syncNow()
    expect(st.status).toBe('idle')
    expect(st.pending).toBe(0)
    const user = await store.getUserByDiscord('d-1')
    const raw = await store.pullRecords(user!.id, 0, 100)
    expect(raw.map((r) => `${r.kind}:${r.id}`).sort()).toEqual(['conversation:c1', 'message:m1', 'note:n1', 'room:r1'])
    expect(raw.map((r) => r.payload).join('')).not.toContain('핸드셰이크')
  })

  it('빈 기기(다른 기기)에서 받으면 기록이 그대로 돌아온다', async () => {
    await db.clearAll()
    sync.resetSyncCursor()
    expect(await db.listConversations()).toEqual([])
    await sync.syncNow()
    expect((await db.listConversations()).map((c) => c.title)).toEqual(['TCP 3-way'])
    expect((await db.listMessages('c1'))[0].content).toBe('핸드셰이크가 뭐야?')
    expect((await db.listNotes())[0].text).toContain('SYN')
    expect(await db.getRoom('r1')).toMatchObject({ subject: '네트워크' })
  })

  it('이 기기에서 아직 안 올린 더 새로운 변경은 서버의 옛것에 덮이지 않는다', async () => {
    await db.renameConversation('c1', '새 이름') // outbox 에 지금 시각으로 적힘
    const sum = await db.applyRemote([{ kind: 'conversation', id: 'c1', updatedAt: 5, deleted: false, data: { ...conv, title: '옛 이름' } }])
    expect(sum.applied).toBe(0)
    expect((await db.getConversation('c1'))?.title).toBe('새 이름')
    await sync.syncNow() // 올리고 나면 서버도 새 이름
    await db.clearAll()
    sync.resetSyncCursor()
    await sync.syncNow()
    expect((await db.getConversation('c1'))?.title).toBe('새 이름')
  })

  it('지운 대화는 다른 기기에서도 지워진다 (메시지까지)', async () => {
    await db.deleteConversation('c1')
    await sync.syncNow()
    await db.clearAll()
    sync.resetSyncCursor()
    await sync.syncNow()
    expect(await db.getConversation('c1')).toBeUndefined()
    expect(await db.listMessages('c1')).toEqual([])
    expect(await db.getRoom('r1')).toBeTruthy() // 방은 그대로
  })

  it('첨부 원문이 아주 큰 메시지는 원문을 줄여 올린다', () => {
    const big = { id: 'm9', conversationId: 'c1', role: 'user', content: '질문', createdAt: 1, attachments: [{ name: 'big.log', size: 3e6, lang: '', text: 'x'.repeat(1_900_000) }] }
    const out = sync.shrinkForSync('message', big) as typeof big
    expect(out.content).toBe('질문')
    expect(out.attachments[0].name).toBe('big.log')
    expect(out.attachments[0].text.length).toBeLessThan(25_000)
    expect(sync.shrinkForSync('message', msg)).toBe(msg) // 작으면 그대로
  })

  it('동기화를 끄면 다시 적지 않는다', async () => {
    await sync.disableSync()
    await db.saveNote({ id: 'n2', text: '끈 뒤 노트', createdAt: 1, updatedAt: 1 })
    expect(await db.countOutbox()).toBe(0)
    expect(sync.syncConsent()).toBe('off')
  })
})
