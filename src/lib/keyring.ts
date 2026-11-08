// 개인 Codyssey API 키 보관 (이 브라우저에만).
// - 키 원문은 저장하지 않는다. 이 기기에서만 쓸 수 있는 "꺼낼 수 없는(non-extractable)" AES-GCM 열쇠로 잠가 IndexedDB 에 둔다.
//   → 개발자 도구 · 백업 파일 · 디스크에 원문이 보이지 않는다. (같은 사이트 안의 스크립트까지 막지는 못하므로 CSP 로 외부 스크립트를 막는다)
// - "이 기기에 기억하기"를 끄면 메모리에만 두고, 새로고침하면 다시 입력한다.
// - 학습 기록 DB('sasu')와 따로 둔다: 백업 · 가져오기에 키가 섞이지 않게.
import { openDB, type IDBPDatabase } from 'idb'

interface Sealed {
  iv: Uint8Array
  data: ArrayBuffer
  hint: string // 화면 표시용 앞 4자 · 뒤 2자
  savedAt: number
}

let dbPromise: Promise<IDBPDatabase> | null = null
function db() {
  dbPromise ??= openDB('sasu-keyring', 1, {
    upgrade(d) {
      d.createObjectStore('kv')
    },
  })
  return dbPromise
}

export function keyHint(key: string) {
  const k = key.trim()
  return k.length <= 8 ? '****' : `${k.slice(0, 4)}…${k.slice(-2)}`
}

// 순수 함수 (테스트용): 주어진 열쇠로 잠그고 풀기
export async function seal(key: string, deviceKey: CryptoKey): Promise<Sealed> {
  const iv = crypto.getRandomValues(new Uint8Array(12))
  const data = await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, deviceKey, new TextEncoder().encode(key.trim()))
  return { iv, data, hint: keyHint(key), savedAt: Date.now() }
}

export async function unseal(s: Sealed, deviceKey: CryptoKey) {
  const plain = await crypto.subtle.decrypt({ name: 'AES-GCM', iv: s.iv as BufferSource }, deviceKey, s.data)
  return new TextDecoder().decode(plain)
}

export function newDeviceKey() {
  return crypto.subtle.generateKey({ name: 'AES-GCM', length: 256 }, false, ['encrypt', 'decrypt'])
}

let memoryKey: string | null = null

export async function saveKey(key: string, remember: boolean) {
  memoryKey = key.trim()
  await forgetStored()
  if (!remember) return
  try {
    const d = await db()
    const deviceKey = await newDeviceKey()
    await d.put('kv', deviceKey, 'deviceKey')
    await d.put('kv', await seal(key, deviceKey), 'sealed')
  } catch {
    // IndexedDB 가 막힌 브라우저(사생활 모드 등): 이번 화면에서만 쓴다
  }
}

// 앱이 켜질 때 한 번: 저장된 키를 풀어 메모리에 올린다
export async function loadKey(): Promise<string | null> {
  if (memoryKey) return memoryKey
  try {
    const d = await db()
    const [deviceKey, sealed] = await Promise.all([d.get('kv', 'deviceKey'), d.get('kv', 'sealed')])
    if (!deviceKey || !sealed) return null
    memoryKey = await unseal(sealed as Sealed, deviceKey as CryptoKey)
    return memoryKey
  } catch {
    return null
  }
}

export const currentKey = () => memoryKey

export async function storedHint(): Promise<{ hint: string; savedAt: number } | null> {
  try {
    const s = (await (await db()).get('kv', 'sealed')) as Sealed | undefined
    return s ? { hint: s.hint, savedAt: s.savedAt } : null
  } catch {
    return null
  }
}

async function forgetStored() {
  try {
    const d = await db()
    await d.delete('kv', 'sealed')
    await d.delete('kv', 'deviceKey')
  } catch {
    /* 무시 */
  }
}

export async function forgetKey() {
  memoryKey = null
  await forgetStored()
}
