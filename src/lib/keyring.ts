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
    blocking() {
      void dbPromise?.then((d) => d.close())
      dbPromise = null
    },
    terminated() {
      dbPromise = null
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

export let lastSave: SaveResult | null = null // 마지막 저장 결과 (기억 실패를 화면에 알린다)

export async function saveKey(key: string, remember: boolean): Promise<SaveResult> {
  lastSave = await doSave(key, remember)
  return lastSave
}

async function doSave(key: string, remember: boolean): Promise<SaveResult> {
  memoryKey = key.trim()
  await forgetStored()
  if (!remember) {
    setMarker(null)
    return 'session'
  }
  try {
    const d = await db()
    const deviceKey = await newDeviceKey()
    const sealed = await seal(key, deviceKey)
    const tx = d.transaction('kv', 'readwrite')
    await Promise.all([tx.store.put(deviceKey, 'deviceKey'), tx.store.put(sealed, 'sealed'), tx.done])
    // 정말 저장됐는지 다시 읽어 풀어 본다 (저장이 조용히 실패하는 브라우저가 있다)
    const [dk, sl] = await Promise.all([d.get('kv', 'deviceKey'), d.get('kv', 'sealed')])
    if (!dk || !sl || (await unseal(sl as Sealed, dk as CryptoKey)) !== key.trim()) throw new Error('read-back failed')
    setMarker(sealed.savedAt)
    // 브라우저가 저장 공간이 모자랄 때 이 사이트 데이터를 지우지 않게 부탁한다 (안 받아 줘도 괜찮다)
    navigator.storage?.persist?.().catch(() => {})
    return 'saved'
  } catch {
    // IndexedDB 가 막힌 브라우저(사생활 모드 · 저장 차단 설정 등): 이번 화면에서만 쓴다 → 화면에 알린다
    setMarker(null)
    return 'memory-only'
  }
}

export type SaveResult = 'saved' | 'memory-only' | 'session'

// "이 주소에 키를 기억해 둔 적이 있다"는 표시 (키 값은 없음, 저장한 시각만). 저장소가 통째로 지워졌는지 알아내는 데 쓴다.
const MARKER = 'sasu-key-remembered'
function setMarker(at: number | null) {
  try {
    if (at) window.localStorage.setItem(MARKER, String(at))
    else window.localStorage.removeItem(MARKER)
  } catch {
    /* 무시 */
  }
}
function getMarker() {
  try {
    return Number(window.localStorage.getItem(MARKER) ?? 0)
  } catch {
    return 0
  }
}

// 앱이 켜질 때 키를 불러온 결과: 키 화면이 "왜 다시 넣어야 하는지" 알려 주는 데 쓴다
// - none: 이 주소에는 기억한 키가 없음 / wiped: 기억해 뒀는데 저장소가 비어 있음 / error: 있는데 열지 못함
export type LoadStatus = 'ok' | 'none' | 'wiped' | 'error'
export let lastLoad: LoadStatus = 'none'

// 앱이 켜질 때 한 번: 저장된 키를 풀어 메모리에 올린다
export async function loadKey(): Promise<string | null> {
  if (memoryKey) return memoryKey
  try {
    const d = await db()
    const [deviceKey, sealed] = await Promise.all([d.get('kv', 'deviceKey'), d.get('kv', 'sealed')])
    if (!deviceKey || !sealed) {
      lastLoad = getMarker() ? 'wiped' : 'none'
      return null
    }
    memoryKey = await unseal(sealed as Sealed, deviceKey as CryptoKey)
    lastLoad = 'ok'
    return memoryKey
  } catch {
    lastLoad = 'error'
    await forgetStored() // 열 수 없는 남은 조각은 치운다
    setMarker(null)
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
  setMarker(null)
}
