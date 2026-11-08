import { describe, expect, it } from 'vitest'
import { findSecrets, maskSecrets, preview } from '../src/lib/secrets'

describe('비밀값 찾기', () => {
  it('API 키 · 토큰 형식을 찾는다', () => {
    const text = [
      'OPENAI=sk-proj-abcdefghijklmnopqrstuvwxyz123456',
      'aws AKIAIOSFODNN7EXAMPLE',
      'gh: ghp_abcdefghijklmnopqrstuvwxyz0123456789',
    ].join('\n')
    const kinds = findSecrets(text).map((h) => h.kind)
    expect(kinds).toContain('API 키 (OpenAI · Anthropic 형식)')
    expect(kinds).toContain('AWS 액세스 키')
    expect(kinds).toContain('GitHub 토큰')
  })

  it('비밀번호 줄은 값만 가린다', () => {
    const text = 'DB_PASSWORD=hunter2hunter2\nDB_HOST=localhost'
    const hits = findSecrets(text)
    expect(hits).toHaveLength(1)
    expect(maskSecrets(text, hits)).toBe('DB_PASSWORD=***\nDB_HOST=localhost')
  })

  it('접속 주소 속 비밀번호를 가린다', () => {
    const text = 'postgres://admin:S3cretPass@db.internal:5432/app'
    expect(maskSecrets(text, findSecrets(text))).toBe('postgres://admin:***@db.internal:5432/app')
  })

  it('개인 키 덩어리를 통째로 가린다', () => {
    const text = 'key:\n-----BEGIN OPENSSH PRIVATE KEY-----\nAAAAB3NzaC1yc2E\n-----END OPENSSH PRIVATE KEY-----\nend'
    const masked = maskSecrets(text, findSecrets(text))
    expect(masked).not.toContain('AAAAB3NzaC1yc2E')
    expect(masked).toContain('end')
  })

  it('환경 변수 참조 · 자리표시는 비밀로 보지 않는다', () => {
    const text = [
      'const apiKey = process.env.OPENAI_API_KEY',
      'password: ${DB_PASSWORD}',
      'token = "your-token-here"',
      'API_KEY=여기에_키를_붙여넣기',
      'password = "********"',
    ].join('\n')
    expect(findSecrets(text)).toEqual([])
  })

  it('평범한 코드 · 질문에는 반응하지 않는다', () => {
    const text = 'function sum(a, b) { return a + b }\nnginx 502 와 504 차이가 뭐야? token bucket 알고리즘도 궁금해'
    expect(findSecrets(text)).toEqual([])
  })

  it('미리보기는 앞뒤만 보여 준다', () => {
    expect(preview('sk-proj-abcdefghijklmnop')).toBe('sk-p…op')
    expect(preview('short')).toBe('***')
  })
})
