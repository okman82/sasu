// 백업 파일 암호화: 학습 기록이 담겨 있으므로 내가 정한 백업 암호로 잠근다.
// PBKDF2(SHA-256)로 암호에서 열쇠를 만들고 AES-GCM 으로 잠근다. 암호를 잊으면 아무도 열 수 없다.

const ITERATIONS = 200_000

export interface EncryptedBackup {
  app: 'sasu-backup'
  v: 1
  kdf: 'PBKDF2-SHA256'
  iter: number
  salt: string
  iv: string
  data: string
}

const toB64 = (bytes: Uint8Array) => btoa(String.fromCharCode(...bytes))
const fromB64 = (s: string) => Uint8Array.from(atob(s), (c) => c.charCodeAt(0))

async function keyFrom(password: string, salt: Uint8Array, iter: number) {
  const base = await crypto.subtle.importKey('raw', new TextEncoder().encode(password), 'PBKDF2', false, ['deriveKey'])
  return crypto.subtle.deriveKey(
    { name: 'PBKDF2', hash: 'SHA-256', salt: salt as BufferSource, iterations: iter },
    base,
    { name: 'AES-GCM', length: 256 },
    false,
    ['encrypt', 'decrypt'],
  )
}

// 큰 데이터도 한 번에 String.fromCharCode 에 넘기지 않도록 나눠서 바꾼다.
function bytesToB64(bytes: Uint8Array) {
  let s = ''
  for (let i = 0; i < bytes.length; i += 0x8000) s += String.fromCharCode(...bytes.subarray(i, i + 0x8000))
  return btoa(s)
}

export async function encryptBackup(plain: string, password: string): Promise<EncryptedBackup> {
  const salt = crypto.getRandomValues(new Uint8Array(16))
  const iv = crypto.getRandomValues(new Uint8Array(12))
  const key = await keyFrom(password, salt, ITERATIONS)
  const cipher = new Uint8Array(await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, key, new TextEncoder().encode(plain)))
  return { app: 'sasu-backup', v: 1, kdf: 'PBKDF2-SHA256', iter: ITERATIONS, salt: toB64(salt), iv: toB64(iv), data: bytesToB64(cipher) }
}

export class BackupError extends Error {}

export async function decryptBackup(file: unknown, password: string): Promise<string> {
  const f = file as Partial<EncryptedBackup>
  if (!f || f.app !== 'sasu-backup' || f.v !== 1 || !f.salt || !f.iv || !f.data || !f.iter) {
    throw new BackupError('사수 백업 파일이 아니에요.')
  }
  const key = await keyFrom(password, fromB64(f.salt), f.iter)
  try {
    const plain = await crypto.subtle.decrypt({ name: 'AES-GCM', iv: fromB64(f.iv) as BufferSource }, key, fromB64(f.data) as BufferSource)
    return new TextDecoder().decode(plain)
  } catch {
    throw new BackupError('백업 암호가 맞지 않아요.')
  }
}
