import { describe, expect, it } from 'vitest'
import { tokenize } from '../src/lib/highlight'
import { closeFence, parseSse } from '../src/lib/ai'

const join = (code: string, lang: string) => tokenize(code, lang).map((t) => t.text).join('')

describe('코드 색칠', () => {
  it('글자를 바꾸지 않는다', () => {
    const samples: [string, string][] = [
      ['python', 'def f(x):\n    # 주석\n    return "a" + str(3.5)\n'],
      ['js', 'const a = `t ${1}` // c\nfunction g() { return 0x1f }'],
      ['bash', 'echo "hi" # x\nls -al /tmp'],
      ['sql', "SELECT * FROM t WHERE name = 'a''b' -- c"],
      ['', 'plain text'],
    ]
    for (const [lang, code] of samples) expect(join(code, lang)).toBe(code)
  })

  it('예약어 · 문자열 · 주석 · 함수를 나눈다', () => {
    const t = tokenize('def hello(name):\n    # say\n    return "hi"', 'python')
    const kinds = Object.fromEntries(t.filter((x) => x.kind).map((x) => [x.text.trim(), x.kind]))
    expect(kinds).toMatchObject({ def: 'kw', hello: 'fn', '# say': 'com', return: 'kw', '"hi"': 'str' })
    expect(tokenize('select id from users', 'sql').filter((x) => x.kind === 'kw').map((x) => x.text)).toEqual(['select', 'from'])
  })
})

describe('SSE 읽기', () => {
  it('data: 줄을 꺼내고 끝나지 않은 조각은 남긴다', () => {
    const { events, rest } = parseSse('data:{"a":1}\n\ndata: [DONE]\n\ndata:{"b"')
    expect(events).toEqual(['{"a":1}', '[DONE]'])
    expect(rest).toBe('data:{"b"')
    expect(parseSse('data:{"a":1}\r\n\r\n').events).toEqual(['{"a":1}'])
  })
})

describe('중지한 답', () => {
  it('열린 코드 블록을 닫는다', () => {
    expect(closeFence('a\n```py\nx = 1')).toBe('a\n```py\nx = 1\n```')
    expect(closeFence('a\n```\nx\n```')).toBe('a\n```\nx\n```')
  })
})
