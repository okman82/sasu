import { describe, expect, it } from 'vitest'
import { anchor, demoteHeadings, fileName, roomMarkdown, summaryMessages, transcript, type RoomDump } from '../src/lib/exportMd'
import { buildMessages, pickNotes, systemPrompt } from '../src/lib/prompt'
import { parseBlocks } from '../src/lib/markdown'
import { eulReul, starters } from '../src/lib/modes'
import type { Note, Room } from '../src/lib/types'

const room: Room = {
  id: 'r1',
  subject: '네트워크',
  unit: 'TCP와 UDP',
  goal: 'TIME_WAIT 를 설명할 수 있게',
  defaultMode: 'learn',
  createdAt: 0,
  updatedAt: 0,
}
const note = (id: string, text: string, roomId?: string): Note => ({ id, roomId, text, createdAt: 0, updatedAt: 0 })

const dump: RoomDump = {
  room,
  notes: [note('n1', 'TIME_WAIT 는 먼저 끊는 쪽', 'r1')],
  conversations: [
    {
      conv: { id: 'c1', roomId: 'r1', title: '3-way 핸드셰이크', mode: 'learn', createdAt: 0, updatedAt: 0 },
      messages: [
        { id: 'm1', conversationId: 'c1', role: 'user', content: '3-way 가 뭐야?\n쉽게', createdAt: 1 },
        {
          id: 'm2',
          conversationId: 'c1',
          role: 'assistant',
          model: 'gpt-5.4',
          content: '# 3-way\nSYN → SYN-ACK → ACK\n```bash\n# 연결 보기\nss -tan\n```',
          createdAt: 2,
        },
        { id: 'm3', conversationId: 'c1', role: 'user', content: '[힌트 요청] ...', request: 'hint', createdAt: 3 },
      ],
    },
  ],
}

describe('학습 방 지시문', () => {
  it('방의 과목 · 단원 · 목표가 지시문에 들어간다', () => {
    const s = systemPrompt('learn', { level: 'junior', goal: '' }, [], room)
    expect(s).toContain('[학습 방]')
    expect(s).toContain('과목: 네트워크')
    expect(s).toContain('단원: TCP와 UDP')
    expect(s).toContain('TIME_WAIT 를 설명할 수 있게')
  })

  it('방 밖 대화에는 방 정보가 없다', () => {
    expect(systemPrompt('quick', { level: 'junior', goal: '' }, [])).not.toContain('[학습 방]')
  })

  it('노트: 이 방 노트 먼저, 공통 노트 다음, 다른 방 노트는 뺀다', () => {
    const notes = [note('a', '공통1'), note('b', '다른 방', 'r2'), note('c', '이 방', 'r1')]
    expect(pickNotes(notes, 'r1').map((n) => n.text)).toEqual(['이 방', '공통1'])
    expect(pickNotes(notes).map((n) => n.text)).toEqual(['공통1'])
    const msgs = buildMessages('learn', { level: 'junior', goal: '' }, notes, [{ role: 'user', content: 'hi' }], room)
    expect(msgs[0].content).toContain('이 방')
    expect(msgs[0].content).not.toContain('다른 방')
  })
})

describe('방 첫 질문 예시', () => {
  it('받침에 맞게 을/를을 붙인다', () => {
    expect(eulReul('함수')).toBe('함수를')
    expect(eulReul('SQL 기본')).toBe('SQL 기본을')
    expect(eulReul('TCP와 UDP')).toBe('TCP와 UDP을(를)')
  })

  it('모드마다 예시가 있고 단원 이름이 들어간다', () => {
    for (const m of ['quick', 'learn', 'socratic', 'debug', 'review', 'digest', 'exam', 'recall'] as const) {
      const list = starters(m, '함수')
      expect(list.length, m).toBeGreaterThan(0)
      expect(list.every((s) => s.includes('함수')), m).toBe(true)
    }
  })
})

describe('README.md 기록 그대로', () => {
  const md = roomMarkdown(dump, new Date('2026-11-08T10:00:00').getTime())

  it('제목 · 목표 · 목차 · 노트 · 대화가 들어간다', () => {
    expect(md.startsWith('# 네트워크 — TCP와 UDP\n')).toBe(true)
    expect(md).toContain('## 학습 목표')
    expect(md).toContain(`- [1. 3-way 핸드셰이크](#${anchor('1. 3-way 핸드셰이크')})`)
    expect(md).toContain('- TIME_WAIT 는 먼저 끊는 쪽')
    expect(md).toContain('### 1. 3-way 핸드셰이크')
    expect(md).toContain('> 3-way 가 뭐야?\n> 쉽게')
    expect(md).toContain('> 💡 **힌트 요청**')
    expect(md).toContain('**🧑‍💻 사수** (GPT-5.4)')
  })

  it('답 안 제목은 대화 제목보다 아래로, 코드 속 # 주석은 그대로', () => {
    expect(md).toContain('#### 3-way')
    expect(md).toContain('# 연결 보기')
    expect(md).not.toContain('#### 연결 보기')
  })

  it('최상위 제목(#)은 하나뿐이고 코드 블록이 깨지지 않는다', () => {
    const blocks = parseBlocks(md)
    expect(blocks.filter((b) => b.type === 'heading' && b.level === 1)).toHaveLength(1)
    expect(blocks.some((b) => b.type === 'code' && b.text.includes('ss -tan'))).toBe(true)
  })

  it('AI 정리본이 있으면 함께 넣고 제목을 두 단계 내린다', () => {
    const withSummary = roomMarkdown({ ...dump, room: { ...room, summary: { content: '# 네트워크\n## 핵심 개념', model: 'gpt-5.4-mini', at: 0 } } })
    expect(withSummary).toContain('## AI 정리본')
    expect(withSummary).toContain('### 네트워크\n#### 핵심 개념')
  })

  it('목차 링크는 GitHub 앵커 규칙을 따른다 (밑줄은 남김)', () => {
    expect(anchor('1. TIME_WAIT 가 왜 생기나?')).toBe('1-time_wait-가-왜-생기나')
  })

  it('확인 문제의 <details> 답 접기를 구조로 읽는다', () => {
    const blocks = parseBlocks('1. 문제\n\n<details><summary>답</summary>\n\n**마지막 ACK** 보낸 쪽\n\n</details>\n\n## 다음')
    expect(blocks.map((b) => b.type)).toEqual(['list', 'details', 'heading'])
    const d = blocks[1]
    expect(d.type === 'details' && d.summary).toBe('답')
    expect(d.type === 'details' && d.blocks[0]).toEqual({ type: 'para', text: '**마지막 ACK** 보낸 쪽' })
  })

  it('파일 이름에 쓸 수 없는 글자를 뺀다', () => {
    expect(fileName({ subject: '리눅스 · 서버', unit: 'CPU/메모리: 진단?' })).toBe('리눅스-서버_CPU-메모리-진단_README.md')
  })

  it('제목 단계 내리기는 ###### 를 넘지 않는다', () => {
    expect(demoteHeadings('##### a\n~~~\n# keep\n~~~', 3)).toBe('###### a\n~~~\n# keep\n~~~')
  })
})

describe('AI 정리본 요청', () => {
  it('과목 · 단원 · 노트 · 대화가 담긴다', () => {
    const { messages, dropped } = summaryMessages(dump)
    expect(dropped).toBe(0)
    expect(messages[0].content).toContain('README.md')
    expect(messages[1].content).toContain('단원: TCP와 UDP')
    expect(messages[1].content).toContain('TIME_WAIT 는 먼저 끊는 쪽')
    expect(messages[1].content).toContain('나: (힌트 요청)')
  })

  it('너무 길면 오래된 대화부터 뺀다', () => {
    const long = (i: number) => ({
      conv: { id: `c${i}`, title: `대화${i}`, mode: 'quick' as const, createdAt: i, updatedAt: i },
      messages: Array.from({ length: 10 }, (_, j) => ({
        id: `${i}-${j}`,
        conversationId: `c${i}`,
        role: 'assistant' as const,
        content: 'x'.repeat(1400), // 대화 하나 약 1.4만 자 → 세 개(4.3만)는 3.2만 한도를 넘는다
        createdAt: j,
      })),
    })
    const big = { ...dump, conversations: [long(1), long(2), long(3)] }
    const t = transcript(big)
    expect(t.dropped).toBe(1)
    expect(t.text).not.toContain('대화1')
    expect(t.text).toContain('대화3')
    expect(t.text.length).toBeLessThanOrEqual(40_000)
  })
})
