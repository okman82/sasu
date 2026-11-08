// 사수 AI 중계 서버의 핵심 로직. 어디서 돌든 같은 규칙을 쓴다. (KITA core.js 에서 가져와 고침)
// - Vercel 배포: api/[route].js 가 부른다
// - 내 PC 개발: functions/index.js (Firebase 에뮬레이터) 가 부른다
//
// 사수는 "내 API 키"로만 쓴다 (0.4.0부터 이용 코드 · 공용 키 없음).
// - 코디세이 참가자의 개인 키는 브라우저에만 저장된다. 요청마다 x-codyssey-key 헤더로 와서 Codyssey 로 넘기고 끝난다.
// - 이 서버는 키를 변수에만 잠깐 들고 있을 뿐 저장 · 기록(console.log) · 캐시하지 않는다. 서버에는 Codyssey 키가 없다.
// - 중계가 필요한 까닭: Codyssey 가 브라우저 직접 호출(CORS)을 막는다 (2026-11-08 확인: 사전 요청 401, CORS 헤더 없음).
import { createRequire } from 'node:module'

const require = createRequire(import.meta.url)
const MODEL_TABLE = require('./models.json').chat
const MODEL_IDS = new Set(MODEL_TABLE.map((m) => m.id))

const BASE = 'https://copa.codyssey.kr'

// 브라우저가 보낼 수 있는 칸만 그대로 넘긴다.
// Codyssey 는 reasoning_effort · response_format 을 받지 않는다 (KITA S0 확인).
const CHAT_FIELDS = ['model', 'messages', 'max_completion_tokens', 'max_tokens']

const MAX_BODY_CHARS = 60_000 // 코드 · 로그를 붙여 넣기 때문에 KITA(2만)보다 넉넉히
const MAX_COMPLETION_TOKENS = 6_000 // 숨은 추론 모델은 4,000 이상 필요 (KITA S0)
const MAX_MESSAGES = 40
const PER_MINUTE = 60 // 한 곳(IP)에서 분당 요청 수 (인스턴스마다)

const pick = (obj, fields) => Object.fromEntries(fields.filter((k) => k in obj).map((k) => [k, obj[k]]))
const reply = (status, body) => ({ status, body })

// 키 모양만 본다 (보이는 ASCII, 16~256자). 진짜 맞는지는 Codyssey 가 판단한다.
export function validKeyShape(k) {
  return typeof k === 'string' && /^[\x21-\x7e]{16,256}$/.test(k.trim())
}

// 한 곳에서 요청이 몰리지 않게 (남의 키를 마구 시험해 보는 것도 늦춘다)
const hits = new Map()
function rateLimited(ip) {
  const now = Date.now()
  const h = hits.get(ip)
  if (!h || now - h.at > 60_000) {
    hits.set(ip, { at: now, count: 1 })
    if (hits.size > 5_000) hits.clear()
    return false
  }
  h.count++
  return h.count > PER_MINUTE
}

async function upstream(method, path, body, key) {
  const res = await fetch(`${BASE}${path}`, {
    method,
    headers: { authorization: `Bearer ${key}`, 'content-type': 'application/json' },
    body: body ? JSON.stringify(body) : undefined,
  })
  const text = await res.text()
  let data
  try {
    data = JSON.parse(text)
  } catch {
    data = { error: { message: text.slice(0, 300) } }
  }
  // 대화 내용 · API 키는 기록하지 않는다. 방법 · 경로 · 상태 코드 · 토큰 수만 남긴다.
  console.log(method, path, res.status, data?.usage?.total_tokens ?? '-')
  return { status: res.status, body: data }
}

// Codyssey 에 지금 있는 모델 목록 (1시간 캐시). 목록은 비밀이 아니라 모두가 함께 쓴다. 키는 캐시하지 않는다.
let modelCache = null
const MODEL_CACHE_MS = 60 * 60 * 1000
async function codysseyModels(key) {
  if (modelCache && Date.now() - modelCache.at < MODEL_CACHE_MS) return modelCache.ids
  const { status, body } = await upstream('GET', '/v1/models', null, key)
  if (status !== 200 || !Array.isArray(body?.data)) return null
  const ids = body.data.map((m) => m.id).filter((id) => typeof id === 'string')
  modelCache = { at: Date.now(), ids }
  return ids
}

/**
 * @param {{ route: string, method: string, body: any, userKey?: string, ip?: string }} req
 * route: 'verify' | 'chat' | 'models'
 * - verify: 본문 { key } 로 받은 키가 맞는지 Codyssey 모델 목록으로 확인 (토큰 0)
 * - chat · models: 헤더 x-codyssey-key 의 키로 Codyssey 를 부른다
 */
export async function handleApi({ route, method, body, userKey, ip = 'unknown' }) {
  if (method !== 'POST') return reply(405, { error: 'method_not_allowed' })

  body = body && typeof body === 'object' ? body : {}
  if (JSON.stringify(body).length > MAX_BODY_CHARS) return reply(413, { error: 'too_long' })

  const given = route === 'verify' ? body.key : userKey
  if (!given) return reply(401, { error: 'no_key' })
  if (!validKeyShape(given)) return reply(400, { error: 'bad_key_shape' })
  if (rateLimited(ip)) return reply(429, { error: 'rate_limited' })
  const key = given.trim()

  if (route === 'verify') {
    const { status } = await upstream('GET', '/v1/models', null, key)
    if (status === 200) return reply(200, { ok: true })
    if (status === 401 || status === 403) return reply(401, { error: 'bad_key' })
    return reply(502, { error: 'upstream_error', status })
  }

  if (route === 'models') {
    const upstreamIds = await codysseyModels(key)
    const all = [...MODEL_IDS]
    return reply(200, {
      checked: !!upstreamIds,
      // Codyssey 목록을 못 받았으면 정보표를 그대로 쓸 수 있다고 본다
      available: all.filter((id) => !upstreamIds || upstreamIds.includes(id)),
      locked: [],
      missing: upstreamIds ? all.filter((id) => !upstreamIds.includes(id)) : [],
    })
  }

  if (route === 'chat') {
    if (!MODEL_IDS.has(body.model)) return reply(400, { error: 'model_not_allowed' })
    if (!Array.isArray(body.messages) || body.messages.length === 0) return reply(400, { error: 'no_messages' })
    if (body.messages.length > MAX_MESSAGES) return reply(400, { error: 'too_many_messages' })
    const okShape = body.messages.every(
      (m) => m && ['system', 'user', 'assistant'].includes(m.role) && typeof m.content === 'string',
    )
    if (!okShape) return reply(400, { error: 'bad_messages' })
    const clean = pick(body, CHAT_FIELDS)
    for (const k of ['max_completion_tokens', 'max_tokens']) {
      if (k in clean) clean[k] = Math.min(Number(clean[k]) || MAX_COMPLETION_TOKENS, MAX_COMPLETION_TOKENS)
    }
    return upstream('POST', '/v1/chat/completions', clean, key)
  }

  return reply(404, { error: 'not_found' })
}
