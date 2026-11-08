import { describe, expect, it } from 'vitest'
import { BackupError, decryptBackup, encryptBackup } from '../src/lib/backupCrypto'

describe('백업 암호화', () => {
  const plain = JSON.stringify({ app: 'sasu', children: [{ nickname: 'TCP', memo: '3-way 핸드셰이크 이해함' }] })

  it('같은 암호로 풀면 원래 내용이 나온다', async () => {
    const file = await encryptBackup(plain, '우리집1234')
    expect(file.app).toBe('sasu-backup')
    expect(file.data).not.toContain('TCP') // 파일 안에 학습 기록이 그대로 보이지 않는다
    expect(await decryptBackup(file, '우리집1234')).toBe(plain)
  })

  it('암호가 틀리면 열리지 않는다', async () => {
    const file = await encryptBackup(plain, 'right-pass')
    await expect(decryptBackup(file, 'wrong-pass')).rejects.toBeInstanceOf(BackupError)
  })

  it('사수 백업 파일이 아니면 거절한다', async () => {
    await expect(decryptBackup({ hello: 1 }, 'x')).rejects.toThrow('사수 백업 파일이 아니에요.')
  })

  it('큰 기록도 저장된다', async () => {
    const big = 'ㄱ'.repeat(300_000)
    const file = await encryptBackup(big, 'pass1234')
    expect(await decryptBackup(file, 'pass1234')).toBe(big)
  })
})
