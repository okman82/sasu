import { describe, expect, it } from 'vitest'
import { SHARE_URL, qrSvgPath } from '../src/lib/share'

describe('사수 공유하기', () => {
  it('공유 주소는 배포 주소(https)다', () => {
    expect(SHARE_URL).toBe('https://sasu-eight.vercel.app')
  })
  it('QR 코드 경로를 만든다 (모서리 찾기 무늬 포함)', () => {
    const { size, d } = qrSvgPath(SHARE_URL)
    expect(size).toBeGreaterThanOrEqual(21)
    expect((size - 17) % 4).toBe(0) // QR 크기는 17 + 4 × 버전
    expect(d.startsWith('M0 0h1v1h-1z')).toBe(true) // 왼쪽 위 칸은 항상 검정
  })
})
