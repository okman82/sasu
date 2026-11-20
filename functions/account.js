// v2 계정: 디스코드 로그인 · 세션 · 서버에 저장하는 API 키 · 기록 동기화 (기획서 14장)
// - 로그인은 디스코드 OAuth2 (Authorization Code + PKCE). 정해진 디스코드 서버의 정해진 역할이 있는 사람만 들어온다.
//   역할은 로그인한 사람 "자신의" 멤버 정보로만 확인한다 (봇 · 서버 관리자 권한 없음).
// - 세션은 무작위 ID 를 httpOnly 쿠키로, 서버에는 그 해시만 둔다. 7일 지나면 다시 로그인 (그때 역할을 다시 확인).
// - 디스코드 토큰은 역할 확인에만 쓰고 저장하지 않는다.
// - API 키 · 기록은 사람마다의 데이터 열쇠로 암호화해 둔다 (crypto.js). 키 · 내용은 로그에 남기지 않는다.
import { createHash } from 'node:crypto'
import { loadKek, newDek, openJson, openText, randomId, sealJson, sealText, sha256, sign, unsign, unwrapDek, wrapDek } from './crypto.js'
import { KINDS, storeFor } from './store.js'

const AUTHORIZE = 'https://discord.com/oauth2/authorize'
const DISCORD_API = 'https://discord.com/api/v10'
const CODYSSEY = 'https://copa.codyssey.kr'

// 개인정보 수집 · 이용 안내의 판 (src/lib/privacy.ts 와 같아야 한다). 이 판에 동의해야 로그인을 시작한다.
export const PRIVACY_VERSION = '2026-11-20'

export const SESSION_COOKIE = 'sasu_sid'
const OAUTH_COOKIE = 'sasu_oauth'
const SESSION_DAYS = 7
const OAUTH_MINUTES = 10
const MAX_PUSH = 200 // 한 번에 올리는 기록 수
const MAX_RECORD_CHARS = 2_000_000 // 기록 하나 (JSON 글자 수)
export const USER_QUOTA_BYTES = 20 * 1024 * 1024 // 사람별 저장 상한 (암호문 기준)
const PULL_LIMIT = 200

export const ACCOUNT_ROUTES = new Set(['me', 'key', 'account', 'auth/login', 'auth/callback', 'auth/logout', 'sync/push', 'sync/pull'])

const reply = (status, body, headers) => ({ status, body, headers })
const redirect = (location, cookies = []) => ({ status: 302, body: undefined, headers: { location, ...(cookies.length && { 'set-cookie': cookies }) } })

export function accountConfig(env = process.env) {
  const kek = loadKek(env)
  const roleIds = String(env.DISCORD_ROLE_IDS ?? '')
    .split(',')
    .map((s) => s.trim())
    .filter(Boolean)
  const redirectUri = String(env.DISCORD_REDIRECT_URI ?? '')
  const ok = !!(env.DISCORD_CLIENT_ID && env.DISCORD_CLIENT_SECRET && env.DISCORD_GUILD_ID && roleIds.length && redirectUri && env.SESSION_SECRET && kek)
  return {
    ok,
    kek,
    roleIds,
    redirectUri,
    clientId: env.DISCORD_CLIENT_ID,
    clientSecret: env.DISCORD_CLIENT_SECRET,
    guildId: env.DISCORD_GUILD_ID,
    sessionSecret: env.SESSION_SECRET,
    secure: redirectUri.startsWith('https://'), // 내 PC(http://localhost)에서는 Secure 를 빼야 쿠키가 붙는다
  }
}

export function parseCookies(header = '') {
  const out = {}
  for (const part of String(header).split(';')) {
    const i = part.indexOf('=')
    if (i > 0) out[part.slice(0, i).trim()] = decodeURIComponent(part.slice(i + 1).trim())
  }
  return out
}

function cookie(name, value, { maxAge, path = '/', secure }) {
  return [`${name}=${encodeURIComponent(value)}`, `Path=${path}`, `Max-Age=${maxAge}`, 'HttpOnly', 'SameSite=Lax', secure && 'Secure'].filter(Boolean).join('; ')
}

const pkceChallenge = (verifier) => createHash('sha256').update(verifier).digest('base64url')
export const keyHint = (key) => `…${String(key).trim().slice(-4)}`

// 쿠키 → 로그인한 사람 (없거나 만료면 null)
async function currentUser({ headers, store }) {
  const sid = parseCookies(headers?.cookie)[SESSION_COOKIE]
  if (!sid || !store) return null
  const s = await store.getSession(sha256(sid))
  if (!s) return null
  const user = await store.getUser(s.userId)
  return user ? { ...user, sidHash: sha256(sid) } : null
}

const dekOf = (user, cfg) => unwrapDek(user.dek, cfg.kek, user.id)

// 중계(/api/chat · /api/models)용: 세션으로 저장된 키를 꺼낸다. 키는 이 함수 밖으로 화면에 나가지 않는다.
export async function sessionApiKey({ headers, env = process.env, store = storeFor(env) }) {
  const cfg = accountConfig(env)
  if (!cfg.ok || !store) return null
  const user = await currentUser({ headers, store })
  if (!user) return null
  const k = await store.getKey(user.id)
  if (!k) return null
  return { userId: user.id, key: openText(k.keyCt, dekOf(user, cfg), `key:${user.id}`) }
}

// Codyssey 가 저장된 키를 거절했을 때 (폐기 · 변경): 서버의 키를 지운다
export async function dropStoredKey(userId, env = process.env, store = storeFor(env)) {
  if (store) await store.deleteKey(userId)
}

async function checkCodysseyKey(key, fetchImpl) {
  const res = await fetchImpl(`${CODYSSEY}/v1/models`, { headers: { authorization: `Bearer ${key}` } })
  return res.status
}

export async function handleAccount({ route, method, query = {}, body, headers = {}, env = process.env, fetchImpl = fetch, store = storeFor(env) }) {
  const cfg = accountConfig(env)
  const enabled = cfg.ok && !!store
  body = body && typeof body === 'object' ? body : {}

  // 화면이 v2 를 쓸 수 있는지 · 누가 로그인했는지
  if (route === 'me') {
    if (method !== 'GET') return reply(405, { error: 'method_not_allowed' })
    if (!enabled) return reply(200, { enabled: false })
    const user = await currentUser({ headers, store })
    if (!user) return reply(200, { enabled: true, user: null })
    const k = await store.getKey(user.id)
    const usage = await store.usage(user.id)
    return reply(200, { enabled: true, user: { id: user.id, name: user.name }, hasKey: !!k, keyHint: k?.hint ?? null, usage: { ...usage, quota: USER_QUOTA_BYTES } })
  }

  if (!enabled) return route.startsWith('auth/') && method === 'GET' ? redirect('/?login=off') : reply(503, { error: 'account_off' })

  // ---------- 디스코드 로그인 ----------
  if (route === 'auth/login') {
    if (query.consent !== PRIVACY_VERSION) return redirect('/?login=consent')
    const state = randomId(16)
    const verifier = randomId(32)
    const signed = sign(Buffer.from(JSON.stringify({ state, verifier, consent: PRIVACY_VERSION, exp: Date.now() + OAUTH_MINUTES * 60_000 })).toString('base64url'), cfg.sessionSecret)
    const url = new URL(AUTHORIZE)
    url.search = new URLSearchParams({
      response_type: 'code',
      client_id: cfg.clientId,
      scope: 'identify guilds.members.read',
      redirect_uri: cfg.redirectUri,
      state,
      code_challenge: pkceChallenge(verifier),
      code_challenge_method: 'S256',
    }).toString()
    return redirect(url.toString(), [cookie(OAUTH_COOKIE, signed, { maxAge: OAUTH_MINUTES * 60, path: '/api/auth', secure: cfg.secure })])
  }

  if (route === 'auth/callback') {
    const clear = cookie(OAUTH_COOKIE, '', { maxAge: 0, path: '/api/auth', secure: cfg.secure })
    if (query.error) return redirect('/?login=cancelled', [clear])
    const raw = unsign(parseCookies(headers.cookie)[OAUTH_COOKIE] ?? '', cfg.sessionSecret)
    let saved = null
    try {
      saved = raw ? JSON.parse(Buffer.from(raw, 'base64url').toString('utf8')) : null
    } catch {
      saved = null
    }
    if (!saved || saved.exp < Date.now() || !query.state || saved.state !== query.state || !query.code) return redirect('/?login=expired', [clear])

    try {
      const tokenRes = await fetchImpl(`${DISCORD_API}/oauth2/token`, {
        method: 'POST',
        headers: { 'content-type': 'application/x-www-form-urlencoded' },
        body: new URLSearchParams({
          client_id: cfg.clientId,
          client_secret: cfg.clientSecret,
          grant_type: 'authorization_code',
          code: String(query.code),
          redirect_uri: cfg.redirectUri,
          code_verifier: saved.verifier,
        }).toString(),
      })
      if (!tokenRes.ok) return redirect('/?login=error', [clear])
      const { access_token: token } = await tokenRes.json()
      const auth = { headers: { authorization: `Bearer ${token}` } }
      const meRes = await fetchImpl(`${DISCORD_API}/users/@me`, auth)
      if (!meRes.ok) return redirect('/?login=error', [clear])
      const me = await meRes.json()
      const memberRes = await fetchImpl(`${DISCORD_API}/users/@me/guilds/${cfg.guildId}/member`, auth)
      if (memberRes.status === 404 || memberRes.status === 403) return redirect('/?login=not_member', [clear])
      if (!memberRes.ok) return redirect('/?login=error', [clear])
      const member = await memberRes.json()
      const roles = Array.isArray(member.roles) ? member.roles.map(String) : []
      if (!cfg.roleIds.some((r) => roles.includes(r))) return redirect('/?login=no_role', [clear])

      const name = String(member.nick || me.global_name || me.username || '디스코드 사용자').slice(0, 64)
      let user = await store.getUserByDiscord(String(me.id))
      const privacyVersion = String(saved.consent ?? PRIVACY_VERSION) // 동의한 안내 판 · 시각을 남긴다
      if (user) await store.touchUser(user.id, { name, avatar: me.avatar ?? null, privacyVersion })
      else {
        const id = randomId(12)
        user = { id, discordId: String(me.id), name, avatar: me.avatar ?? null, dek: wrapDek(newDek(), cfg.kek, id), privacyVersion }
        await store.createUser(user)
      }
      const sid = randomId(32)
      await store.createSession({ idHash: sha256(sid), userId: user.id, expiresAt: Date.now() + SESSION_DAYS * 86_400_000, device: String(headers['user-agent'] ?? '').slice(0, 120) })
      console.log('login ok') // 누구인지 · 토큰은 남기지 않는다
      return redirect('/?login=ok', [clear, cookie(SESSION_COOKIE, sid, { maxAge: SESSION_DAYS * 86_400, secure: cfg.secure })])
    } catch (e) {
      console.log('login error', String(e?.message ?? e).slice(0, 80))
      return redirect('/?login=error', [clear])
    }
  }

  // ---------- 여기부터 로그인한 사람만 ----------
  if (method !== 'GET' && !String(headers['content-type'] ?? '').includes('application/json')) return reply(415, { error: 'json_only' }) // 다른 사이트의 폼 전송 막기 (+ SameSite 쿠키)
  const user = await currentUser({ headers, store })

  if (route === 'auth/logout') {
    if (method !== 'POST') return reply(405, { error: 'method_not_allowed' })
    if (user) await store.deleteSession(user.sidHash)
    return reply(200, { ok: true }, { 'set-cookie': [cookie(SESSION_COOKIE, '', { maxAge: 0, secure: cfg.secure })] })
  }

  if (!user) return reply(401, { error: 'login_required' })

  if (route === 'key') {
    if (method === 'DELETE') {
      await store.deleteKey(user.id)
      return reply(200, { ok: true })
    }
    if (method !== 'POST') return reply(405, { error: 'method_not_allowed' })
    const key = String(body.key ?? '').trim()
    if (!/^[\x21-\x7e]{16,256}$/.test(key)) return reply(400, { error: 'bad_key_shape' })
    const status = await checkCodysseyKey(key, fetchImpl) // 토큰을 쓰지 않는 모델 목록으로 확인
    if (status === 401 || status === 403) return reply(401, { error: 'bad_key' })
    if (status === 429) return reply(429, { error: 'rate_limited' })
    if (status !== 200) return reply(502, { error: 'upstream_error' })
    await store.putKey(user.id, { keyCt: sealText(key, dekOf(user, cfg), `key:${user.id}`), hint: keyHint(key) })
    return reply(200, { ok: true, keyHint: keyHint(key) })
  }

  // 탈퇴: 키 · 기록 · 세션을 모두 지운다
  if (route === 'account') {
    if (method !== 'DELETE') return reply(405, { error: 'method_not_allowed' })
    await store.deleteUser(user.id)
    return reply(200, { ok: true }, { 'set-cookie': [cookie(SESSION_COOKIE, '', { maxAge: 0, secure: cfg.secure })] })
  }

  if (route === 'sync/push') {
    if (method !== 'POST') return reply(405, { error: 'method_not_allowed' })
    const list = Array.isArray(body.records) ? body.records : null
    if (!list || list.length > MAX_PUSH) return reply(400, { error: 'bad_records' })
    const dek = dekOf(user, cfg)
    const rows = []
    for (const r of list) {
      const kind = String(r?.kind ?? '')
      const id = String(r?.id ?? '')
      const updatedAt = Number(r?.updatedAt)
      if (!KINDS.has(kind) || !/^[\w-]{1,80}$/.test(id) || !Number.isFinite(updatedAt) || updatedAt <= 0) return reply(400, { error: 'bad_record' })
      if (r.deleted) {
        rows.push({ kind, id, updatedAt, deleted: true, payload: null, size: 0 })
        continue
      }
      const json = JSON.stringify(r.data ?? null)
      if (json.length > MAX_RECORD_CHARS) return reply(413, { error: 'record_too_large', id })
      const payload = sealJson(r.data ?? null, dek, `rec:${user.id}:${kind}:${id}`)
      rows.push({ kind, id, updatedAt, deleted: false, payload, size: payload.length })
    }
    const { bytes } = await store.usage(user.id)
    const adding = rows.reduce((s, r) => s + r.size, 0)
    if (bytes + adding > USER_QUOTA_BYTES) return reply(413, { error: 'quota_exceeded', bytes, quota: USER_QUOTA_BYTES })
    await store.pushRecords(user.id, rows)
    return reply(200, { ok: true, accepted: rows.length })
  }

  if (route === 'sync/pull') {
    if (method !== 'GET') return reply(405, { error: 'method_not_allowed' })
    const since = Math.max(0, Number(query.since) || 0)
    const rows = await store.pullRecords(user.id, since, PULL_LIMIT + 1)
    const more = rows.length > PULL_LIMIT
    const page = rows.slice(0, PULL_LIMIT)
    const dek = dekOf(user, cfg)
    const records = page.map((r) => ({
      kind: r.kind,
      id: r.id,
      updatedAt: r.updatedAt,
      deleted: r.deleted,
      data: r.deleted || !r.payload ? null : openJson(r.payload, dek, `rec:${user.id}:${r.kind}:${r.id}`),
    }))
    return reply(200, { records, seq: page.length ? page[page.length - 1].seq : since, more })
  }

  return reply(404, { error: 'not_found' })
}
