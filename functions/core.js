// 사수 AI 중계 서버의 핵심 로직. 어디서 돌든 같은 규칙을 쓴다. (KITA core.js 에서 가져와 고침)
// - Vercel 배포: api/[route].js 가 부른다
// - 내 PC 개발: functions/index.js (Firebase 에뮬레이터) 가 부른다
//
// 사수는 "내 API 키"로만 쓴다 (0.4.0부터 이용 코드 · 공용 키 없음).
// - 코디세이 참가자의 개인 키는 브라우저에만 저장된다. 요청마다 x-codyssey-key 헤더로 와서 Codyssey 로 넘기고 끝난다.
// - 이 서버는 키를 변수에만 잠깐 들고 있을 뿐 저장 · 기록(console.log) · 캐시하지 않는다. 서버에는 Codyssey 키가 없다.
// - 중계가 필요한 까닭: Codyssey 가 브라우저 직접 호출(CORS)을 막는다 (2026-11-08 확인: 사전 요청 401, CORS 헤더 없음).
import { visits } from './visits.js'
import { createRequire } from 'node:module'

const require = createRequire(import.meta.url)
const MODEL_TABLE = require('./models.json').chat
const MODEL_IDS = new Set(MODEL_TABLE.map((m) => m.id))

const BASE = 'https://copa.codyssey.kr'

// 브라우저가 보낼 수 있는 칸만 그대로 넘긴다.
// Codyssey 는 reasoning_effort · response_format 을 받지 않는다 (KITA S0 확인).
const CHAT_FIELDS = ['model', 'messages', 'max_completion_tokens', 'max_tokens']

const MAX_BODY_CHARS = 1_000_000 // 입력창 제한은 없앴다. Vercel 요청 크기 한도(4.5MB) 안에서 서버를 지키는 값 (한글 100만 자 ≈ 3MB)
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

// 기록에는 모델 이름 모양(영문 · 숫자 · . _ -, 40자 이하)만 남긴다. 다른 값은 '-'
export function logModel(model) {
  return typeof model === 'string' && /^[\w.-]{1,40}$/.test(model) ? model : '-'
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
  // 대화 내용 · API 키는 기록하지 않는다. 방법 · 경로 · 상태 코드 · 모델 이름 · 토큰 수만 남긴다.
  console.log(method, path, res.status, logModel(body?.model), data?.usage?.total_tokens ?? '-')
  return { status: res.status, body: data }
}

// Codyssey 오류를 화면이 알아듣는 몇 가지로 나눈다. (원문 메시지는 200자까지만 detail 로 붙인다 — 키는 들어 있지 않다)
// 확인된 모양 (2026-11-08):
//   잘못된 키   401 { error: { code: 'authentication_failed', type: 'authentication_error' } }
//   권한 없음   403 { code: 403, errors: { code: 'public_api_scope_denied', message: '요청 권한이 없습니다.' } }
//   한도 소진   아직 못 봄 → 402 · 429 이거나 메시지에 quota · 한도 · 토큰 · 초과 · 부족 같은 말이 있으면 한도 소진으로 본다
export function classifyUpstreamError(status, body) {
  const code = String(body?.errors?.code ?? body?.error?.code ?? body?.error?.type ?? '')
  const msg = String(body?.errors?.message ?? body?.error?.message ?? (typeof body?.message === 'string' ? body.message : '') ?? '')
  const text = `${code} ${msg}`.toLowerCase()
  const detail = msg.slice(0, 200)
  if (status === 401 || /authentication|unauthori[sz]ed|invalid[_ ]?api[_ ]?key/.test(text)) return reply(401, { error: 'bad_key' })
  // 키가 발급된 소속 기관에 그 AI 회사(provider) 키가 없을 때 (Codyssey 매뉴얼 8장: 403 "Provider credentials are unavailable" 또는 503)
  if (status === 503 || /provider credentials/.test(text)) return reply(503, { error: 'provider_unavailable', detail })
  if (/rate[_ ]?limit|too many requests/.test(text)) return reply(429, { error: 'upstream_rate_limited', detail })
  if (status === 402 || status === 429 || /quota|exceed|insufficient|credit|balance|token[_ ]?limit|usage[_ ]?limit|한도|토큰|초과|부족|소진/.test(text))
    return reply(402, { error: 'quota_exceeded', detail })
  if (status === 403 || /scope|forbidden|권한/.test(text)) return reply(403, { error: 'scope_denied', detail })
  return reply(502, { error: 'upstream_error', status, detail })
}

// 스트리밍 답 (P3): Codyssey 의 SSE(text/event-stream)를 그대로 흘려보낸다. 끝에 토큰 수(usage)가 오도록 include_usage 를 켠다.
// 오류는 스트림이 시작되기 전에 JSON 으로 와서 평소처럼 나눈다. 기록에는 경로 · 상태 · 모델 · 토큰 수만 남긴다 (내용은 안 봄).
async function streamChat(clean, key) {
  const res = await fetch(`${BASE}/v1/chat/completions`, {
    method: 'POST',
    headers: { authorization: `Bearer ${key}`, 'content-type': 'application/json', accept: 'text/event-stream' },
    body: JSON.stringify({ ...clean, stream: true, stream_options: { include_usage: true } }),
  })
  const type = res.headers.get('content-type') ?? ''
  if (res.status >= 400 || !res.body || !type.includes('text/event-stream')) {
    const text = await res.text()
    let data
    try {
      data = JSON.parse(text)
    } catch {
      data = { error: { message: text.slice(0, 300) } }
    }
    console.log('POST', '/v1/chat/completions', res.status, logModel(clean.model), data?.usage?.total_tokens ?? '-', 'stream')
    // 스트림을 못 줬지만 답은 왔다 (스트리밍을 안 받는 경우): 평소 JSON 답으로 돌려준다
    return res.status < 400 ? reply(res.status, data) : classifyUpstreamError(res.status, data)
  }
  let tail = ''
  const decoder = new TextDecoder()
  const logUsage = () => {
    const m = tail.match(/"total_tokens"\s*:\s*(\d+)/g)
    console.log('POST', '/v1/chat/completions', res.status, logModel(clean.model), m ? m.at(-1).replace(/\D/g, '') : '-', 'stream')
  }
  const reader = res.body.getReader()
  const stream = new ReadableStream({
    async pull(controller) {
      const { done, value } = await reader.read()
      if (done) {
        logUsage()
        controller.close()
        return
      }
      tail = (tail + decoder.decode(value, { stream: true })).slice(-2000)
      controller.enqueue(value)
    },
    cancel(reason) {
      logUsage()
      return reader.cancel(reason) // 화면에서 "중지"를 누르면 Codyssey 쪽 읽기도 멈춘다
    },
  })
  return { status: 200, stream, headers: { 'content-type': 'text/event-stream; charset=utf-8', 'x-accel-buffering': 'no' } }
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
export async function handleApi({ route, method, body, userKey, ip = 'unknown', env, fetchImpl }) {
  if (method !== 'POST') return reply(405, { error: 'method_not_allowed' })

  body = body && typeof body === 'object' ? body : {}

  // 방문자 수: 키 없이 쓰는 유일한 경로. 숫자만 세고 읽는다 (functions/visits.js)
  if (route === 'visit') {
    if (rateLimited(ip)) return reply(429, { error: 'rate_limited' })
    return visits({ count: body.count === true, ...(env && { env }), ...(fetchImpl && { fetchImpl }) })
  }
  if (JSON.stringify(body).length > MAX_BODY_CHARS) return reply(413, { error: 'too_long' })

  const given = route === 'verify' ? body.key : userKey
  if (!given) return reply(401, { error: 'no_key' })
  if (!validKeyShape(given)) return reply(400, { error: 'bad_key_shape' })
  if (rateLimited(ip)) return reply(429, { error: 'rate_limited' })
  const key = given.trim()

  if (route === 'verify') {
    const { status, body: upBody } = await upstream('GET', '/v1/models', null, key)
    if (status === 200) return reply(200, { ok: true })
    const err = classifyUpstreamError(status, upBody)
    // 확인 단계에서는 "한도 소진"도 키 자체는 맞는 것이므로 그대로 알려 준다
    return err.body.error === 'scope_denied' ? reply(401, { error: 'bad_key' }) : err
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
    if (body.stream === true) return streamChat(clean, key)
    const res = await upstream('POST', '/v1/chat/completions', clean, key)
    return res.status < 400 ? res : classifyUpstreamError(res.status, res.body)
  }

  return reply(404, { error: 'not_found' })
}
