// 새 대화 대시보드의 학습 통계 — 이 기기에 저장된 대화 · 메시지 시각만으로 계산한다 (서버로 보내지 않음)
import type { ModeId } from './types'

export interface StatMessage {
  conversationId: string
  role: 'user' | 'assistant'
  content: string
  request?: 'hint' | 'solution'
  createdAt: number
}
export interface StatConv {
  id: string
  mode: ModeId
}

const DAY = 86_400_000
const SESSION_GAP = 30 * 60_000 // 30분 넘게 쉬면 다른 공부 시간으로 본다
const PER_QUESTION = 2 * 60_000 // 질문 하나를 읽고 쓰는 데 드는 기본 시간

export const dayStart = (t: number) => {
  const d = new Date(t)
  d.setHours(0, 0, 0, 0)
  return d.getTime()
}

export interface StudyStats {
  questions: number // 직접 쓴 질문 수 (힌트 · 풀이 버튼 제외)
  conversations: number
  week: { day: number; count: number }[] // 오늘까지 7일, 날마다 질문 수
  weekQuestions: number
  activeDays: number // 최근 7일 중 공부한 날
  streak: number // 오늘(또는 어제)까지 이어서 공부한 날
  minutes: number // 어림 공부 시간 (분)
  weekMinutes: number
  topMode?: ModeId
}

// 공부 시간 어림: 대화마다 질문 시각을 이어 붙이고, 30분 넘게 비면 끊는다. 질문마다 2분을 더한다
function studyMs(times: number[]) {
  const ts = [...times].sort((a, b) => a - b)
  let ms = 0
  for (let i = 0; i < ts.length; i++) {
    ms += PER_QUESTION
    if (i > 0 && ts[i] - ts[i - 1] <= SESSION_GAP) ms += ts[i] - ts[i - 1]
  }
  return ms
}

export function studyStats(messages: StatMessage[], convs: StatConv[], now = Date.now()): StudyStats {
  const asks = messages.filter((m) => m.role === 'user' && !m.request)
  const today = dayStart(now)
  const week = Array.from({ length: 7 }, (_, i) => ({ day: today - (6 - i) * DAY, count: 0 }))
  const days = new Set<number>()
  for (const m of asks) {
    const d = dayStart(m.createdAt)
    days.add(d)
    const slot = week.find((w) => w.day === d)
    if (slot) slot.count++
  }
  let streak = 0
  for (let d = days.has(today) ? today : today - DAY; days.has(d); d = dayStart(d - DAY / 2)) streak++

  const byConv = new Map<string, number[]>()
  const weekByConv = new Map<string, number[]>()
  for (const m of asks) {
    byConv.set(m.conversationId, [...(byConv.get(m.conversationId) ?? []), m.createdAt])
    if (m.createdAt >= week[0].day) weekByConv.set(m.conversationId, [...(weekByConv.get(m.conversationId) ?? []), m.createdAt])
  }
  const sum = (map: Map<string, number[]>) => Math.round([...map.values()].reduce((s, ts) => s + studyMs(ts), 0) / 60_000)

  const modeCount = new Map<ModeId, number>()
  for (const c of convs) modeCount.set(c.mode, (modeCount.get(c.mode) ?? 0) + 1)
  const topMode = [...modeCount.entries()].sort((a, b) => b[1] - a[1])[0]?.[0]

  return {
    questions: asks.length,
    conversations: convs.length,
    week,
    weekQuestions: week.reduce((s, w) => s + w.count, 0),
    activeDays: week.filter((w) => w.count > 0).length,
    streak,
    minutes: sum(byConv),
    weekMinutes: sum(weekByConv),
    topMode,
  }
}

// 자주 쓰는 질문: 같은 첫 줄로 두 번 이상 물은 것. 없으면 최근 질문(겹치지 않게)
export function frequentPrompts(messages: StatMessage[], limit = 4): { text: string; count: number }[] {
  const asks = messages.filter((m) => m.role === 'user' && !m.request && m.content.trim()).sort((a, b) => b.createdAt - a.createdAt)
  const key = (s: string) => s.trim().split('\n')[0].replace(/\s+/g, ' ').slice(0, 80)
  const counts = new Map<string, { text: string; count: number }>()
  for (const m of asks) {
    const k = key(m.content).toLowerCase()
    const hit = counts.get(k)
    if (hit) hit.count++
    else counts.set(k, { text: key(m.content), count: 1 })
  }
  const repeated = [...counts.values()].filter((x) => x.count > 1).sort((a, b) => b.count - a.count)
  const recent = [...counts.values()].filter((x) => x.count === 1)
  return [...repeated, ...recent].slice(0, limit)
}

export function formatMinutes(min: number) {
  if (min < 60) return `${min}분`
  const h = Math.floor(min / 60)
  const m = min % 60
  return m ? `${h}시간 ${m}분` : `${h}시간`
}

// 하루 중 때에 맞는 인사
export function greeting(now = new Date()) {
  const h = now.getHours()
  if (h < 5) return '늦은 밤에도 공부 중이네요'
  if (h < 11) return '좋은 아침이에요'
  if (h < 17) return '좋은 오후예요'
  if (h < 22) return '좋은 저녁이에요'
  return '오늘도 수고했어요'
}

// 추천 주제: 방이 있으면 그 단원 중심, 없으면 날마다 바뀌는 기본 주제
const TOPICS = [
  'HTTP와 HTTPS 차이',
  'TCP와 UDP',
  'Docker 이미지와 컨테이너',
  'Git merge와 rebase',
  '리눅스 파일 권한(chmod)',
  'REST API 설계 원칙',
  'DNS가 주소를 찾는 과정',
  '프로세스와 스레드',
  'SQL 인덱스',
  'nginx 리버스 프록시',
  '쿠키 · 세션 · JWT',
  '해시 테이블',
  'CI/CD 파이프라인',
  'Big-O 표기법',
]
export function suggestedTopics(now = Date.now(), count = 4) {
  const start = Math.floor(now / DAY) % TOPICS.length
  return Array.from({ length: count }, (_, i) => TOPICS[(start + i * 3) % TOPICS.length])
}
