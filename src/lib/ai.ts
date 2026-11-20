// AI 호출은 이 파일 한 곳에서만 한다. (KITA ai.ts 에서 가져와 모델 고르기 중심으로 고침)
// Codyssey 는 reasoning_effort · response_format 을 받지 않는다 → 답은 마크다운 글로 받는다.
import { addUsage, getSettings, monthUsage, newId } from './db'
import { apiPost } from './access'
import { estimateTokens, modelInfo, multiplierOf } from './models'
import { modeInfo } from './modes'
import type { ChatMessage } from './prompt'
import type { Conversation, ModeId, Settings } from './types'

export class AiError extends Error {}

// 토큰이 모자랄 때: local = 이 기기에서 정한 한도를 다 씀 / server = Codyssey 가 한도 소진으로 거절
// 화면은 이 오류를 받으면 충전 요청 안내 카드(TopUpNotice)를 보여 준다.
export class QuotaError extends AiError {
  constructor(
    public kind: 'local' | 'server',
    message: string,
    public detail = '',
  ) {
    super(message)
  }
}

export const USAGE_EVENT = 'sasu-usage'

export function thisMonth(at = Date.now()) {
  const d = new Date(at)
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`
}

// 이 대화에서 쓸 모델: 대화에서 고른 것 → 설정에서 모드별로 고른 것 → 추천
export function resolveModel(conv: Pick<Conversation, 'mode' | 'model'>, settings: Pick<Settings, 'modeModels'>) {
  return conv.model ?? settings.modeModels[conv.mode] ?? modeInfo(conv.mode).defaultModel
}

export async function assertUnderLimit() {
  const [used, settings] = await Promise.all([monthUsage(thisMonth()), getSettings()])
  if (used >= settings.monthlyLimit) {
    throw new QuotaError(
      'local',
      `이번 달 한도(${settings.monthlyLimit.toLocaleString()}토큰)를 다 쓴 것으로 보여요. 충전받았다면 설정에서 한도를 늘리거나 콘솔 숫자로 맞춰 주세요.`,
    )
  }
}

const ERRORS: Record<string, string> = {
  model_not_allowed: '이 모델은 사수에서 쓸 수 없어요. 다른 모델을 골라 주세요.',
  scope_denied: '이 키로는 쓸 수 없어요(권한 없음). 다른 모델을 골라 보고, 그래도 안 되면 키 발급 때 API 호환 방식을 OpenAI로 골랐는지 확인해 주세요 (설정 → 키 발급 · 확인 방법).',
  upstream_rate_limited: 'Codyssey가 잠깐 요청을 막았어요(너무 빠름). 1분 뒤에 다시 해 주세요.',
  rate_limited: '잠깐 동안 요청이 너무 많았어요. 1분 뒤에 다시 해 주세요.',
  upstream_error: 'Codyssey 서버에서 오류가 났어요. 잠시 뒤 다시 해 주세요.',
  provider_unavailable:
    '키를 발급한 소속 기관에 이 AI 회사의 키가 등록돼 있지 않아요. 다른 회사의 모델(GPT · Claude · Gemini 중)을 골라 보고, 계속되면 기관 운영자(퍼실)에게 문의해 주세요. 여러 기관에 속해 있다면 AI 키가 있는 기관에서 키를 다시 발급해요.',
  too_long: '한 번에 보낼 수 있는 양(약 100만 자)을 넘었어요. 꼭 필요한 부분만 남겨 주세요.',
  too_many_messages: '대화가 너무 길어요. 새 대화로 시작해 주세요.',
}

export interface TutorReply {
  content: string
  totalTokens: number
  stopped?: boolean // 사용자가 "중지"를 눌러 중간까지만 받았다
}

function requestBody(model: string, messages: ChatMessage[], maxOut?: number) {
  const info = modelInfo(model)
  const limitField = info?.limitField ?? 'max_completion_tokens'
  // 숨은 추론 모델은 정해 둔 상한(5,000)보다 줄이지 않는다 (줄이면 빈 답이 나온다, KITA S0)
  const limit = Math.max(maxOut ?? 0, info?.maxOut ?? 2500)
  return { model, messages, [limitField]: limit }
}

// 실패한 응답 → 알아듣기 쉬운 오류
function failure(res: Response, data: { error?: unknown; detail?: unknown } | null): never {
  const code = typeof data?.error === 'string' ? data.error : ''
  if (code === 'quota_exceeded')
    throw new QuotaError('server', 'Codyssey가 토큰 한도를 다 썼다고 알려 왔어요. 충전 전까지는 질문할 수 없어요.', String(data?.detail ?? ''))
  // Vercel 이 직접 돌려주는 응답은 JSON 이 아니다: 요청이 너무 큼(413) · 60초 초과(504)
  if (res.status === 413) throw new AiError(ERRORS.too_long)
  if (res.status === 504) throw new AiError('답이 60초 안에 오지 않았어요. 글을 줄이거나 빠른 모델로 다시 해 보세요.')
  if (code === 'bad_key' || code === 'no_key') throw new AiError('Codyssey가 API 키를 거절했어요(폐기 · 변경). 키를 다시 넣어 주세요.')
  const detail = typeof data?.detail === 'string' && data.detail ? ` (${data.detail})` : ''
  const upstreamMsg = (data?.error as { message?: string } | undefined)?.message
  throw new AiError((ERRORS[code] ?? upstreamMsg ?? (code || `AI 서버 오류 (${res.status})`)) + detail)
}

type Usage = { prompt_tokens?: number; completion_tokens?: number; total_tokens?: number }

async function recordUsage(model: string, mode: ModeId | 'summary', u: Usage) {
  const total = Number(u.total_tokens ?? 0)
  await addUsage({
    id: newId(),
    month: thisMonth(),
    at: Date.now(),
    model,
    mode,
    promptTokens: Number(u.prompt_tokens ?? 0),
    completionTokens: Number(u.completion_tokens ?? 0),
    totalTokens: total,
    charged: total * multiplierOf(model),
  })
  window.dispatchEvent(new Event(USAGE_EVENT)) // 위쪽 사용량 막대를 새로 그린다
  return total
}

function finish(model: string, content: string, finishReason: unknown, total: number): TutorReply {
  const text = content.trim()
  if (!text) {
    throw new AiError(
      modelInfo(model)?.hiddenReasoning
        ? '답이 비어 있어요. 이 모델은 보이지 않는 추론에 토큰을 많이 써서 그럴 수 있어요. 다른 모델로 다시 해 보세요.'
        : '답이 비어 있어요. 다시 해 보세요.',
    )
  }
  return { content: finishReason === 'length' ? `${text}\n\n*(답이 길어 여기서 잘렸어요. "이어서"라고 보내면 계속해요.)*` : text, totalTokens: total }
}

export async function callTutor(model: string, mode: ModeId | 'summary', messages: ChatMessage[], maxOut?: number): Promise<TutorReply> {
  await assertUnderLimit()
  let res: Response
  try {
    res = await apiPost('/api/chat', requestBody(model, messages, maxOut))
  } catch {
    throw new AiError('인터넷 연결을 확인해 주세요.')
  }
  const data = await res.json().catch(() => null)
  if (!res.ok) failure(res, data)
  const total = await recordUsage(model, mode, data?.usage ?? {})
  return finish(model, String(data?.choices?.[0]?.message?.content ?? ''), data?.choices?.[0]?.finish_reason, total)
}

// SSE 덩어리에서 "data:" 줄들을 꺼낸다 (Codyssey 는 "data:{...}" 처럼 띄어쓰기 없이 보낸다). 끝나지 않은 조각은 rest 로 남긴다
export function parseSse(buffer: string): { events: string[]; rest: string } {
  const parts = buffer.split(/\r?\n\r?\n/)
  const rest = parts.pop() ?? ''
  const events = parts.flatMap((p) =>
    p
      .split(/\r?\n/)
      .filter((l) => l.startsWith('data:'))
      .map((l) => l.slice(5).trimStart()),
  )
  return { events, rest }
}

// 코드 블록 중간에서 끊겼으면 닫아 준다 (뒤에 붙이는 안내가 코드로 보이지 않게)
export function closeFence(text: string) {
  return (text.match(/^\s*```/gm) ?? []).length % 2 ? `${text}\n\`\`\`` : text
}

// 스트리밍으로 받기 (P3): 글자가 오는 대로 onDelta 로 알린다. signal 로 중지하면 받은 데까지 돌려준다.
// 서버가 스트림을 못 주면(JSON 답) 평소처럼 처리한다.
export async function streamTutor(
  model: string,
  mode: ModeId,
  messages: ChatMessage[],
  { signal, onDelta, estimatePrompt = 0 }: { signal?: AbortSignal; onDelta: (text: string) => void; estimatePrompt?: number },
): Promise<TutorReply> {
  await assertUnderLimit()
  let res: Response
  try {
    res = await apiPost('/api/chat', { ...requestBody(model, messages), stream: true }, signal)
  } catch {
    if (signal?.aborted) throw new AiError('답을 받기 전에 중지했어요.')
    throw new AiError('인터넷 연결을 확인해 주세요.')
  }
  if (!(res.headers.get('content-type') ?? '').includes('text/event-stream')) {
    const data = await res.json().catch(() => null)
    if (!res.ok) failure(res, data)
    const total = await recordUsage(model, mode, data?.usage ?? {})
    const r = finish(model, String(data?.choices?.[0]?.message?.content ?? ''), data?.choices?.[0]?.finish_reason, total)
    onDelta(r.content)
    return r
  }

  let content = ''
  let usage: Usage | null = null
  let finishReason: unknown
  let buffer = ''
  let cut = false
  const reader = res.body!.getReader()
  const decoder = new TextDecoder()
  try {
    for (;;) {
      const { done, value } = await reader.read()
      if (done) break
      buffer += decoder.decode(value, { stream: true })
      const { events, rest } = parseSse(buffer)
      buffer = rest
      for (const ev of events) {
        if (ev === '[DONE]') continue
        let chunk
        try {
          chunk = JSON.parse(ev)
        } catch {
          continue
        }
        if (chunk.usage) usage = chunk.usage
        const choice = chunk.choices?.[0]
        if (choice?.finish_reason) finishReason = choice.finish_reason
        const delta = choice?.delta?.content
        if (typeof delta === 'string' && delta) {
          content += delta
          onDelta(content)
        }
      }
    }
  } catch {
    if (!signal?.aborted) {
      if (!content) throw new AiError('답을 받는 중에 연결이 끊겼어요. 다시 해 보세요.')
      cut = true
    }
  }
  const stopped = !!signal?.aborted

  // 중지했거나 끝에 토큰 수가 안 왔으면 어림값으로 기록한다 (사용량 막대가 덜 세지 않게)
  const out = estimateTokens(content)
  const total = await recordUsage(model, mode, usage ?? { prompt_tokens: estimatePrompt, completion_tokens: out, total_tokens: estimatePrompt + out })
  if (stopped || cut) {
    if (!content.trim()) throw new AiError('답을 받기 전에 중지했어요.')
    const note = stopped ? '중지했어요. 여기까지 받은 답이에요.' : '연결이 끊겨 여기까지만 받았어요.'
    return { content: `${closeFence(content.trim())}\n\n*(${note})*`, totalTokens: total, stopped }
  }
  return finish(model, content, finishReason, total)
}

// Codyssey 에 지금 있는 모델 + 서버가 허용한 모델
export interface ModelAvailability {
  checked: boolean
  available: string[]
  locked: string[]
  missing: string[]
}

let availabilityCache: Promise<ModelAvailability | null> | null = null

export function fetchAvailability(force = false) {
  if (force || !availabilityCache) {
    availabilityCache = apiPost('/api/models', {})
      .then((r) => (r.ok ? (r.json() as Promise<ModelAvailability>) : null))
      .catch(() => null)
  }
  return availabilityCache
}
