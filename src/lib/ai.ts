// AI 호출은 이 파일 한 곳에서만 한다. (KITA ai.ts 에서 가져와 모델 고르기 중심으로 고침)
// Codyssey 는 reasoning_effort · response_format 을 받지 않는다 → 답은 마크다운 글로 받는다.
import { addUsage, getSettings, monthUsage, newId } from './db'
import { apiPost } from './access'
import { modelInfo, multiplierOf } from './models'
import { modeInfo } from './modes'
import type { ChatMessage } from './prompt'
import type { Conversation, ModeId, Settings } from './types'

export class AiError extends Error {}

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
    throw new AiError(
      `이번 달 사용 한도(${settings.monthlyLimit.toLocaleString()}토큰)를 다 썼어요. 설정에서 한도를 바꾸거나 다음 달 1일에 다시 써 주세요.`,
    )
  }
}

const ERRORS: Record<string, string> = {
  model_not_allowed: '이 모델은 지금 서버에서 허용하지 않아요. 설정에서 다른 모델을 골라 주세요.',
  too_long: '보내는 글이 너무 길어요. 로그나 코드를 꼭 필요한 부분만 남겨 주세요.',
  too_many_messages: '대화가 너무 길어요. 새 대화로 시작해 주세요.',
}

export async function callTutor(model: string, mode: ModeId | 'summary', messages: ChatMessage[], maxOut?: number) {
  await assertUnderLimit()
  const info = modelInfo(model)
  const limitField = info?.limitField ?? 'max_completion_tokens'
  // 숨은 추론 모델은 정해 둔 상한(5,000)보다 줄이지 않는다 (줄이면 빈 답이 나온다, KITA S0)
  const limit = Math.max(maxOut ?? 0, info?.maxOut ?? 2500)
  let res: Response
  try {
    res = await apiPost('/api/chat', { model, messages, [limitField]: limit })
  } catch {
    throw new AiError('인터넷 연결을 확인해 주세요.')
  }
  const data = await res.json().catch(() => null)
  if (res.status === 401) throw new AiError('Codyssey가 API 키를 거절했어요(폐기 · 변경). 키를 다시 넣어 주세요.')
  if (res.status === 429) throw new AiError('잠깐 동안 요청이 너무 많았어요. 1분 뒤에 다시 해 주세요.')
  if (!res.ok) {
    const code = typeof data?.error === 'string' ? data.error : ''
    throw new AiError(ERRORS[code] ?? data?.error?.message ?? (code || `AI 서버 오류 (${res.status})`))
  }

  const u = data?.usage ?? {}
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

  const content = String(data?.choices?.[0]?.message?.content ?? '').trim()
  const finish = data?.choices?.[0]?.finish_reason
  if (!content) {
    throw new AiError(
      info?.hiddenReasoning
        ? '답이 비어 있어요. 이 모델은 보이지 않는 추론에 토큰을 많이 써서 그럴 수 있어요. 다른 모델로 다시 해 보세요.'
        : '답이 비어 있어요. 다시 해 보세요.',
    )
  }
  return { content: finish === 'length' ? `${content}\n\n*(답이 길어 여기서 잘렸어요. "이어서"라고 보내면 계속해요.)*` : content, totalTokens: total }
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
