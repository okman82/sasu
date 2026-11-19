// 학습 방의 기록을 README.md 형식으로 만든다.
// - 기록 그대로: 앱 안에서 만든다 (토큰 0)
// - AI 정리본: 대화를 AI 에게 보내 공부 노트 형식으로 정리받는다
import { modeInfo } from './modes'
import { modelInfo } from './models'
import type { ChatMessage } from './prompt'
import type { Conversation, MessageRecord, Note, Room } from './types'
import { composeContent, fenceFor, formatSize } from './attachments'

export interface RoomDump {
  room: Room
  conversations: { conv: Conversation; messages: MessageRecord[] }[]
  notes: Note[]
}

const day = (at: number) => new Date(at).toLocaleDateString('ko-KR', { year: 'numeric', month: 'long', day: 'numeric' })
const time = (at: number) => new Date(at).toLocaleString('ko-KR', { month: 'numeric', day: 'numeric', hour: '2-digit', minute: '2-digit' })

// GitHub 처럼 제목에서 앵커를 만든다 (목차 링크용)
export function anchor(text: string) {
  return text
    .trim()
    .toLowerCase()
    .replace(/[^\p{L}\p{N}\s_-]/gu, '') // GitHub 은 밑줄(_)을 남긴다
    .replace(/\s+/g, '-')
}

// 제목(#) 단계를 by 만큼 내린다 (최대 ######). 코드 블록 안의 "# 주석" 줄은 건드리지 않는다.
export function demoteHeadings(md: string, by: number) {
  let fence: string | null = null
  return md
    .split('\n')
    .map((line) => {
      const f = line.match(/^\s*(`{3,}|~{3,})/)
      if (f) {
        if (!fence) fence = f[1]
        else if (line.trim().startsWith(fence)) fence = null
        return line
      }
      if (fence) return line
      return line.replace(/^(#{1,6}) /, (_, h: string) => `${'#'.repeat(Math.min(6, h.length + by))} `)
    })
    .join('\n')
}

// 내가 붙인 파일: 이름 · 크기 + 언어를 적은 코드 블록
function filesBlock(m: MessageRecord) {
  if (!m.attachments?.length) return ''
  return m.attachments
    .map((a) => {
      const f = fenceFor(a.text)
      return `\n\n**📎 ${a.name}** · ${formatSize(a.size)}${a.detail ? ` · ${a.detail}` : ''}\n\n${f}${a.lang}\n${a.text.replace(/\n$/, '')}\n${f}`
    })
    .join('')
}

function userBlock(m: MessageRecord) {
  if (m.request === 'hint') return '> 💡 **힌트 요청**'
  if (m.request === 'solution') return '> 👀 **풀이 요청**'
  // 내 글은 인용으로 감싼다. 코드 블록이 있으면 인용 대신 그대로 둔다 (인용 안 코드는 깨지기 쉬움).
  if (/```|~~~/.test(m.content)) return `**🙋 나**\n\n${demoteHeadings(m.content, 3)}${filesBlock(m)}`
  return `**🙋 나**\n\n${m.content
    .split('\n')
    .map((l) => `> ${l}`)
    .join('\n')}${filesBlock(m)}`
}

export function roomMarkdown({ room, conversations, notes }: RoomDump, now = Date.now()) {
  const msgCount = conversations.reduce((s, c) => s + c.messages.length, 0)
  const out: string[] = []
  out.push(`# ${room.subject} — ${room.unit}`, '')
  out.push(`> 사수(SASU) 학습 기록 · ${day(now)} 내려받음 · 대화 ${conversations.length}개 · 메시지 ${msgCount}개`, '')
  if (room.goal.trim()) out.push('## 학습 목표', '', room.goal.trim(), '')

  if (conversations.length) {
    out.push('## 목차', '')
    conversations.forEach(({ conv }, i) => {
      const title = `${i + 1}. ${conv.title}`
      out.push(`- [${title}](#${anchor(title)}) · ${modeInfo(conv.mode).label}`)
    })
    out.push('')
  }

  if (notes.length) {
    out.push('## 학습 노트', '')
    for (const n of notes) out.push(`- ${n.text.replace(/\n+/g, ' ')}`)
    out.push('')
  }

  if (room.summary) {
    out.push('## AI 정리본', '', `> ${modelInfo(room.summary.model)?.label ?? room.summary.model} · ${time(room.summary.at)}`, '')
    // 정리본 안의 제목 단계를 두 칸 내려 "## AI 정리본" 아래에 넣는다
    out.push(demoteHeadings(room.summary.content, 2), '')
  }

  out.push('## 대화 기록', '')
  if (!conversations.length) out.push('아직 대화가 없어요.', '')
  conversations.forEach(({ conv, messages }, i) => {
    out.push(`### ${i + 1}. ${conv.title}`, '')
    out.push(`*${modeInfo(conv.mode).label} · ${time(conv.createdAt)}*`, '')
    for (const m of messages) {
      if (m.role === 'user') out.push(userBlock(m), '')
      else {
        const who = m.model ? ` (${modelInfo(m.model)?.label ?? m.model})` : ''
        // 답 안의 제목은 "### n. 대화 제목" 보다 아래 단계가 되게 내린다
        out.push(`**🧑‍💻 사수**${who}`, '', demoteHeadings(m.content, 3), '')
      }
    }
    out.push('---', '')
  })
  return out.join('\n').replace(/\n{3,}/g, '\n\n').trimEnd() + '\n'
}

export function fileName(room: Pick<Room, 'subject' | 'unit'>) {
  const safe = (s: string) =>
    s
      .replace(/[\\/:*?"<>|]+/g, ' ')
      .replace(/[·\s]+/g, '-')
      .replace(/-+/g, '-')
      .replace(/^-|-$/g, '')
  return `${safe(room.subject)}_${safe(room.unit)}_README.md`
}

export function downloadText(name: string, text: string) {
  const blob = new Blob([text], { type: 'text/markdown;charset=utf-8' })
  const url = URL.createObjectURL(blob)
  const a = document.createElement('a')
  a.href = url
  a.download = name
  a.click()
  setTimeout(() => URL.revokeObjectURL(url), 1000)
}

// ---------- AI 정리본 ----------
const TRANSCRIPT_CHARS = 32_000 // 중계 서버 요청 크기(6만 자) 안에 넉넉히
const MESSAGE_CHARS = 2_000

// 대화를 AI 에게 보낼 글로 줄인다. 너무 길면 오래된 대화부터 뺀다.
export function transcript(dump: RoomDump) {
  const parts = dump.conversations.map(({ conv, messages }) => {
    const lines = messages.map((m) => {
      const who = m.role === 'user' ? '나' : '사수'
      const body = m.request === 'hint' ? '(힌트 요청)' : m.request === 'solution' ? '(풀이 요청)' : composeContent(m.content, m.attachments)
      return `${who}: ${body.length > MESSAGE_CHARS ? `${body.slice(0, MESSAGE_CHARS)}…(생략)` : body}`
    })
    return `## 대화: ${conv.title} (${modeInfo(conv.mode).label})\n${lines.join('\n\n')}`
  })
  const kept: string[] = []
  let size = 0
  for (let i = parts.length - 1; i >= 0; i--) {
    if (size + parts[i].length > TRANSCRIPT_CHARS && kept.length) break
    kept.unshift(parts[i].slice(0, TRANSCRIPT_CHARS))
    size += parts[i].length
  }
  const dropped = parts.length - kept.length
  return { text: kept.join('\n\n'), dropped }
}

export const SUMMARY_RULES = `너는 "사수"다. 학습자가 한 학습 방에서 나눈 대화 기록을 GitHub README.md 형식의 공부 노트로 정리한다.

[규칙]
- 한국어 마크다운. 대화에 실제로 나온 내용만 정리한다. 대화에 없는 내용을 지어내지 않는다. 대화 속 설명이 틀렸다면 바로잡고 "(바로잡음)"이라고 적는다.
- 학습자가 나중에 이 파일만 읽고 복습할 수 있게, 대화체가 아니라 정리된 문서로 쓴다.
- 비밀값(API 키 · 비밀번호)이 보이면 *** 로 가린다.
- 아래 구조를 따른다. 내용이 없는 절은 빼도 된다.

# {과목} — {단원}
> 한 줄 요약

## 핵심 개념
### 개념 이름
- 정의 · 왜 중요한지 · 예시 (짧게)

## 명령어 · 코드 모음
(언어를 적은 코드 블록 + 한 줄 설명)

## 헷갈렸던 것
- 처음 생각 → 바른 이해
(학습자가 대화에서 실제로 틀리게 말했거나 헷갈려한 것만 쓴다. 그런 일이 없었으면 이 절은 통째로 뺀다. 둘 다 맞는 말을 오개념처럼 만들지 않는다.)

## 확인 문제
1. 문제
<details><summary>답</summary>

답과 짧은 설명

</details>

## 다음에 공부할 것
- 이어서 볼 개념 2~4개`

export function summaryMessages(dump: RoomDump): { messages: ChatMessage[]; dropped: number } {
  const { room, notes } = dump
  const { text, dropped } = transcript(dump)
  const head = [`과목: ${room.subject}`, `단원: ${room.unit}`]
  if (room.goal.trim()) head.push(`목표: ${room.goal.trim()}`)
  if (notes.length) head.push(`학습 노트:\n${notes.map((n) => `- ${n.text}`).join('\n')}`)
  return {
    messages: [
      { role: 'system', content: SUMMARY_RULES },
      { role: 'user', content: `${head.join('\n')}\n\n[대화 기록${dropped ? ` — 오래된 대화 ${dropped}개는 길어서 뺌` : ''}]\n${text}` },
    ],
    dropped,
  }
}
