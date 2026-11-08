// 백업 내보내기 · 가져오기. 기록이 이 브라우저에만 있어서, 지워지기 전에 파일로 옮겨 둘 수 있게 한다. (KITA 그대로)
import { BACKUP_STORES, dumpAll, replaceAll, type BackupData } from './db'
import { BackupError, decryptBackup, encryptBackup } from './backupCrypto'

interface BackupPayload {
  app: 'sasu'
  version: 1
  exportedAt: number
  data: BackupData
}

export const MIN_PASSWORD = 4

export async function exportBackup(password: string) {
  if (password.length < MIN_PASSWORD) throw new BackupError(`백업 암호는 ${MIN_PASSWORD}자 이상이어야 해요.`)
  const payload: BackupPayload = { app: 'sasu', version: 1, exportedAt: Date.now(), data: await dumpAll() }
  const encrypted = await encryptBackup(JSON.stringify(payload), password)
  const blob = new Blob([JSON.stringify(encrypted)], { type: 'application/json' })
  const d = new Date()
  const name = `sasu-backup-${d.getFullYear()}${String(d.getMonth() + 1).padStart(2, '0')}${String(d.getDate()).padStart(2, '0')}.json`
  const url = URL.createObjectURL(blob)
  const a = document.createElement('a')
  a.href = url
  a.download = name
  a.click()
  setTimeout(() => URL.revokeObjectURL(url), 1000)
  return { name, conversations: payload.data.conversations.length }
}

// 파일을 열어 내용만 먼저 확인한다 (아직 기기에 쓰지 않음).
export async function readBackup(file: File, password: string): Promise<BackupPayload> {
  let parsed: unknown
  try {
    parsed = JSON.parse(await file.text())
  } catch {
    throw new BackupError('파일을 읽을 수 없어요.')
  }
  const payload = JSON.parse(await decryptBackup(parsed, password)) as BackupPayload
  if (payload.app !== 'sasu' || payload.version !== 1 || !payload.data) throw new BackupError('사수 백업 파일이 아니에요.')
  for (const s of BACKUP_STORES) if (!Array.isArray(payload.data[s])) payload.data[s] = []
  return payload
}

export async function restoreBackup(payload: BackupPayload) {
  await replaceAll(payload.data)
}
