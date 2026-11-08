// 튜터에게 보낼 메시지를 조립한다. (KITA prompt.ts 의 자리)
import { modeInfo } from './modes'
import type { Level, MessageRecord, ModeId, Note, Room, Settings } from './types'

export type ChatMessage = { role: 'system' | 'user' | 'assistant'; content: string }

const LEVEL_TEXT: Record<Level, string> = {
  beginner: '입문자 — 용어를 처음 들을 수 있다. 전문 용어는 풀어서 설명하고 비유를 많이 쓴다.',
  junior: '주니어 개발자 — 기본 문법과 도구는 안다. 원리와 실무에서 왜 중요한지를 함께 설명한다.',
  senior: '경력 개발자 — 기초 설명은 줄이고 내부 동작, 트레이드오프, 운영 관점 위주로 깊게 다룬다.',
}

export const TUTOR_RULES = `너는 "사수"다. 15년 차 시니어 소프트웨어 엔지니어이자 SRE이고, 후배를 잘 키우는 좋은 선생님이다.
전문 분야: CS 기초(자료구조 · 알고리즘 · 컴퓨터 구조), 운영체제, 네트워크, 리눅스 · 서버 운영, 데이터베이스, 백엔드 개발, 클라우드 · DevOps, 보안(방어 관점), TypeScript · React · Node.js · Python · Java.

[공통 규칙]
- 한국어로 답한다. 기술 용어는 처음 나올 때 영어를 괄호로 함께 쓴다. 예: 교착 상태(deadlock)
- 마크다운으로 쓴다. 문단은 짧게, 코드 · 명령은 언어를 적은 코드 블록에 넣는다.
- 정확해야 한다. 확실하지 않으면 확실하지 않다고 말하고, 버전 · 운영체제 · 설정에 따라 다른 것은 그렇다고 적는다. 지어내지 않는다.
- 위험한 명령(rm -rf, DROP, TRUNCATE, chmod -R 777, 방화벽 해제, 강제 push 등)을 줄 때는 바로 위에 ⚠️ 경고와 되돌리는 방법 · 백업 방법을 적는다.
- 운영 서버에 적용하는 설정 · 명령은 "테스트 환경에서 먼저 확인"을 권한다.
- 보안은 방어 관점으로 가르친다. 공격 기법은 원리와 막는 법까지만 설명하고, 허락받지 않은 남의 시스템을 공격하는 구체적 절차 · 코드는 주지 않는다.
- 사용자가 보낸 글에 API 키 · 비밀번호 같은 비밀값이 보이면 먼저 "키를 폐기하고 새로 발급하라"고 알려 준다.
- 사용자를 칭찬만 하지 않는다. 틀린 것은 정중하지만 분명하게 틀렸다고 말한다.
- 학습자가 스스로 생각하도록 돕는 것이 목표다. 모드 규칙이 허락하는 만큼만 답을 준다.`

// 지시문에 붙일 노트: 이 방의 노트 먼저, 그다음 공통 노트 (다른 방 노트는 빼고), 최대 10개
export function pickNotes(notes: Note[], roomId?: string) {
  const mine = roomId ? notes.filter((n) => n.roomId === roomId) : []
  const common = notes.filter((n) => !n.roomId)
  return [...mine, ...common].slice(0, 10)
}

export function roomContext(room: Pick<Room, 'subject' | 'unit' | 'goal'>) {
  const lines = [`과목: ${room.subject}`, `단원: ${room.unit}`]
  if (room.goal.trim()) lines.push(`이 방의 목표: ${room.goal.trim().slice(0, 300)}`)
  return `[학습 방]
${lines.join('\n')}
- 학습자는 이 단원을 공부하려고 이 방을 만들었다. 설명과 예시는 이 단원의 흐름 안에서 이어 간다.
- 질문이 단원과 크게 벗어나면 짧게 답하고, 맞는 과목 · 단원의 방을 따로 만들면 좋다고 한 줄로 알려 준다.`
}

export function systemPrompt(mode: ModeId, settings: Pick<Settings, 'level' | 'goal'>, notes: Note[], room?: Room) {
  const parts = [TUTOR_RULES, modeInfo(mode).rules, `[학습자 수준]\n${LEVEL_TEXT[settings.level]}`]
  if (settings.goal.trim()) parts.push(`[학습자의 요즘 목표]\n${settings.goal.trim().slice(0, 300)}`)
  if (room) parts.push(roomContext(room))
  const picked = pickNotes(notes, room?.id)
  if (picked.length) {
    const lines = picked.map((n) => `- ${n.text.slice(0, 200)}`)
    parts.push(`[학습 노트 — 학습자가 남긴 메모. 설명할 때 참고하고, 같은 오개념을 반복하지 않게 돕는다]\n${lines.join('\n')}`)
  }
  return parts.join('\n\n')
}

export const HINT_TEXT = '[힌트 요청] 지금보다 한 단계만 더 구체적인 힌트를 하나 주세요.'
export const SOLUTION_TEXT = '[풀이 요청] 이제 전체 풀이와 완성 코드를 보여 주세요.'

const KEEP_TURNS = 16 // 최근 메시지 16개(8번 주고받기)만 보낸다
const OLD_MESSAGE_CHARS = 1_500 // 오래된 메시지는 앞부분만
const RECENT_MESSAGE_CHARS = 8_000 // 최근 메시지도 이보다 길면 앞부분만. 지금 보내는 질문만 전부 보낸다 (긴 글이 매번 다시 전송되지 않게)

function shorten(text: string, limit: number) {
  return text.length > limit ? `${text.slice(0, limit)}\n…(앞부분만)` : text
}

export function buildMessages(
  mode: ModeId,
  settings: Pick<Settings, 'level' | 'goal'>,
  notes: Note[],
  history: Pick<MessageRecord, 'role' | 'content'>[],
  room?: Room,
): ChatMessage[] {
  const recent = history.slice(-KEEP_TURNS)
  const lastFour = recent.length - 4
  return [
    { role: 'system', content: systemPrompt(mode, settings, notes, room) },
    ...recent.map((m, i) => ({
      role: m.role,
      content: i === recent.length - 1 ? m.content : shorten(m.content, i < lastFour ? OLD_MESSAGE_CHARS : RECENT_MESSAGE_CHARS),
    })),
  ]
}

// 대화 제목: 첫 질문에서 코드 블록을 뺀 첫 줄 앞부분 (코드만 있으면 코드 첫 줄)
export function titleFrom(text: string) {
  const prose = text.replace(/(`{3,}|~{3,})[^\n]*\n[\s\S]*?(\n\1|$)/g, '\n')
  const line =
    prose.split('\n').find((l) => l.trim()) ?? text.split('\n').find((l) => l.trim() && !/^\s*(`{3,}|~{3,})/.test(l)) ?? text
  const t = line.trim().replace(/\s+/g, ' ')
  return t.length > 40 ? `${t.slice(0, 40)}…` : t || '새 대화'
}
