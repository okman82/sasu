// Codyssey 모델 정보표. 중계 서버와 같은 파일(functions/models.json)을 읽는다.
import table from '../../functions/models.json'

export interface ModelInfo {
  id: string
  vendor: 'OpenAI' | 'Anthropic' | 'Google'
  multiplier: number
  label: string
  note: string
  limitField: 'max_completion_tokens' | 'max_tokens'
  maxOut: number
  hiddenReasoning?: boolean
  expensive?: boolean
}

export const CHAT_MODELS = table.chat as ModelInfo[]

const byId = new Map(CHAT_MODELS.map((m) => [m.id, m]))

export function modelInfo(id: string): ModelInfo | undefined {
  return byId.get(id)
}

export function multiplierOf(id: string) {
  return byId.get(id)?.multiplier ?? 1
}

// 한국어 · 영어 · 코드가 섞인 글의 토큰 수 대략 (GPT 새 토크나이저 기준, KITA 측정값으로 맞춤)
export function estimateTokens(text: string) {
  let hangul = 0
  for (const ch of text) if (ch >= '가' && ch <= '힣') hangul++
  const other = text.length - hangul
  return Math.ceil(hangul * 0.9 + other / 3.6)
}

// 이번 요청이 한도에서 대략 얼마나 빠질지 (답 길이는 평균 800토큰, 숨은 추론 모델은 +900으로 본다)
export function estimateCharge(modelId: string, inputTokens: number) {
  const m = byId.get(modelId)
  const out = 800 + (m?.hiddenReasoning ? 900 : 0)
  const anthropicKo = m?.vendor === 'Anthropic' ? 1.7 : 1 // KITA S0: Claude 는 같은 한국어에 입력 토큰 약 1.7배
  return Math.round((inputTokens * anthropicKo + out) * multiplierOf(modelId))
}
