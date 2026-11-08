import { describe, expect, it } from 'vitest'
import { buildMessages, systemPrompt, titleFrom } from '../src/lib/prompt'
import { resolveModel } from '../src/lib/ai'
import { CHAT_MODELS, estimateCharge, estimateTokens } from '../src/lib/models'
import { MODES } from '../src/lib/modes'
import { parseBlocks, parseInline } from '../src/lib/markdown'

const settings = { level: 'junior' as const, goal: '백엔드 이직 준비' }

describe('튜터 지시문', () => {
  it('모드 규칙 · 수준 · 목표 · 노트가 들어간다', () => {
    const s = systemPrompt('socratic', settings, [{ id: '1', text: 'TCP 순서 보장을 몰랐음', createdAt: 0, updatedAt: 0 }])
    expect(s).toContain('[모드: 스스로 풀기')
    expect(s).toContain('주니어 개발자')
    expect(s).toContain('백엔드 이직 준비')
    expect(s).toContain('TCP 순서 보장을 몰랐음')
  })

  it('최근 16개 메시지만 보내고, 오래된 긴 메시지는 자른다', () => {
    const history = Array.from({ length: 30 }, (_, i) => ({
      role: (i % 2 ? 'assistant' : 'user') as 'user' | 'assistant',
      content: `${i}:` + 'x'.repeat(3000),
    }))
    const msgs = buildMessages('quick', settings, [], history)
    expect(msgs).toHaveLength(17) // system + 16
    expect(msgs[1].content.startsWith('14:')).toBe(true)
    expect(msgs[1].content).toContain('(앞부분만)')
    expect(msgs.at(-1)!.content.length).toBe(3003) // 마지막 4개는 그대로
  })

  it('대화 제목은 첫 줄 앞부분', () => {
    expect(titleFrom('```js\nconsole.log(1)\n```\n왜 이게 undefined야?')).toBe('왜 이게 undefined야?')
    expect(titleFrom('a'.repeat(60))).toHaveLength(41)
  })
})

describe('모델 고르기', () => {
  it('대화에서 고른 것 → 설정 → 추천 순서', () => {
    expect(resolveModel({ mode: 'review' }, { modeModels: {} })).toBe('claude-sonnet-4')
    expect(resolveModel({ mode: 'review' }, { modeModels: { review: 'gpt-5.4' } })).toBe('gpt-5.4')
    expect(resolveModel({ mode: 'review', model: 'gemini-3-flash' }, { modeModels: { review: 'gpt-5.4' } })).toBe('gemini-3-flash')
  })

  it('모드 추천 모델은 모두 정보표에 있고 비싼 모델이 아니다', () => {
    for (const m of MODES) {
      const info = CHAT_MODELS.find((x) => x.id === m.defaultModel)
      expect(info, m.id).toBeDefined()
      expect(info!.expensive).toBeFalsy()
    }
  })

  it('예상 차감량은 배수를 따른다', () => {
    expect(estimateCharge('gpt-5.4', 1000)).toBe(2 * estimateCharge('gpt-5.4-mini', 1000))
    expect(estimateTokens('안녕하세요')).toBe(5)
  })
})

describe('마크다운 나누기', () => {
  it('코드 블록 · 표 · 목록 · 문단', () => {
    const md = ['## 제목', '', '문단 `code` 입니다', '', '```bash', 'ls -al', '```', '', '- 하나', '- 둘', '', '| a | b |', '|---|---|', '| 1 | 2 |'].join('\n')
    const types = parseBlocks(md).map((b) => b.type)
    expect(types).toEqual(['heading', 'para', 'code', 'list', 'table'])
    const code = parseBlocks(md)[2]
    expect(code).toEqual({ type: 'code', lang: 'bash', text: 'ls -al' })
  })

  it('닫히지 않은 코드 블록도 끝까지 코드로 본다', () => {
    expect(parseBlocks('```\nabc\ndef')).toEqual([{ type: 'code', lang: '', text: 'abc\ndef' }])
  })

  it('한 줄 안 꾸밈 · 링크 (http 만)', () => {
    const parts = parseInline('**굵게** 와 `x` 그리고 [문서](https://example.com) [나쁜](javascript:alert(1))')
    expect(parts.map((p) => p.type)).toEqual(['bold', 'text', 'code', 'text', 'link', 'text'])
  })
})

describe('새로 열었는지 판단 (메인 화면에서 시작)', async () => {
  const { isFreshStart } = await import('../src/lib/session')
  const now = 10_000_000
  it('창을 닫았다 열면(세션 없음) 새로 연 것', () => {
    expect(isFreshStart(false, now - 1000, now)).toBe(true)
  })
  it('쓰는 중 새로고침은 새로 연 것이 아니다', () => {
    expect(isFreshStart(true, now - 60_000, now)).toBe(false)
  })
  it('탭이 복원돼도 30분 넘게 안 썼으면 새로 연 것', () => {
    expect(isFreshStart(true, now - 31 * 60_000, now)).toBe(true)
  })
})

describe('긴 글 보내기 (입력 글자 수 제한 없음)', () => {
  const long = '가'.repeat(20_000)
  it('지금 보내는 질문은 길어도 전부 보낸다', () => {
    const msgs = buildMessages('quick', settings, [], [{ role: 'user', content: long }])
    expect(msgs.at(-1)!.content).toBe(long)
  })
  it('다음 질문부터는 긴 글의 앞부분만 보낸다 (토큰 보호)', () => {
    const msgs = buildMessages('quick', settings, [], [
      { role: 'user', content: long },
      { role: 'assistant', content: '답' },
      { role: 'user', content: '이어서 질문' },
    ])
    expect(msgs[1].content.length).toBeLessThan(8_100)
    expect(msgs[1].content).toContain('(앞부분만)')
    expect(msgs.at(-1)!.content).toBe('이어서 질문')
  })
})
