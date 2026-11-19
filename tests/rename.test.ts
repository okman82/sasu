import { describe, expect, it } from 'vitest'
import { MAX_TITLE, cleanTitle } from '../src/lib/db'

describe('대화 이름 바꾸기', () => {
  it('앞뒤 · 여러 칸 공백을 정리하고 60자까지만', () => {
    expect(cleanTitle('  리눅스   권한  정리 ')).toBe('리눅스 권한 정리')
    expect(cleanTitle('줄\n바꿈')).toBe('줄 바꿈')
    expect(cleanTitle('가'.repeat(80))).toHaveLength(MAX_TITLE)
  })
  it('빈 이름은 빈 문자열 (저장하지 않음)', () => {
    expect(cleanTitle('   ')).toBe('')
  })
})
