export type ModeId = 'quick' | 'learn' | 'socratic' | 'debug' | 'review' | 'digest' | 'exam' | 'recall'

export type Level = 'beginner' | 'junior' | 'senior'

export interface Settings {
  id: 'main'
  level: Level
  goal: string // 요즘 공부 목표 (튜터 지시문에 붙는다)
  modeModels: Partial<Record<ModeId, string>> // 모드별로 내가 고른 모델 (없으면 추천 모델)
  monthlyLimit: number // 한 달 한도 (차감 배수 반영). 기본 100만 = 네이토 API 기본 지급량
  limitChosen?: boolean // 사용자가 설정에서 직접 고른 한도인지 (아니면 기본값을 따른다)
  // 콘솔(학습 네이토 화면)에 보이는 사용량으로 맞춘 기준점. 이 뒤로는 이 기기에서 쓴 양을 더한다.
  usageSync?: { month: string; value: number; at: number }
  createdAt: number
}

// 학습 방: 과목 · 단원별로 대화와 노트를 모아 두는 곳. 방의 과목 · 단원 · 목표가 튜터 지시문에 붙는다.
export interface Room {
  id: string
  subject: string // 과목 (예: 네트워크)
  unit: string // 단원 (예: TCP와 UDP)
  goal: string // 이 방에서 이루고 싶은 것 (선택)
  defaultMode: ModeId // 이 방에서 새 대화를 열 때 기본 모드
  summary?: { content: string; model: string; at: number } // 마지막 AI 정리본 (다시 내려받기용)
  createdAt: number
  updatedAt: number
}

export interface Conversation {
  id: string
  roomId?: string // 없으면 방 밖의 "빠른 질문"
  title: string
  mode: ModeId
  model?: string // 이 대화에서만 쓰는 모델 (없으면 모드 기본)
  starred?: boolean // 즐겨찾기
  createdAt: number
  updatedAt: number
}

// 질문에 붙인 텍스트 파일 (이 브라우저에만 저장, AI 에는 글자로 붙여 보낸다)
export interface Attachment {
  name: string
  size: number // 바이트
  text: string
  lang: string // 코드 블록 언어 (python · javascript …, 모르면 '')
  detail?: string // 문서에서 뽑았을 때 덧붙일 정보 (예: "12쪽 · 글자만", "시트 3개 · 표")
}

export interface MessageRecord {
  id: string
  conversationId: string
  role: 'user' | 'assistant'
  content: string
  model?: string
  totalTokens?: number
  request?: 'hint' | 'solution' // 스스로 풀기 모드에서 버튼으로 보낸 요청
  attachments?: Attachment[] // 이 질문에 붙인 파일
  rating?: 'up' | 'down' // 답 평가 (이 기기에만, AI 로 보내지 않음)
  starred?: boolean // 저장한 답 (즐겨찾기에 모임)
  createdAt: number
}

export interface Note {
  id: string
  roomId?: string // 없으면 모든 대화에서 참고하는 공통 노트
  text: string
  createdAt: number
  updatedAt: number
}

export interface UsageRecord {
  id: string
  month: string // 2026-11
  at: number
  model: string
  mode: ModeId | 'summary' // summary: 방 기록 AI 정리본
  promptTokens: number
  completionTokens: number
  totalTokens: number
  charged: number // 차감 배수 반영
}
