// 학습 기록은 이 브라우저 안(IndexedDB)에만 저장한다. 서버로 보내지 않는다. (KITA db.ts 에서 가져와 고침)
import { openDB, type DBSchema, type IDBPDatabase } from 'idb'
import type { Conversation, MessageRecord, Note, Room, Settings, UsageRecord } from './types'
import { syncedUsage } from './usage'

interface SasuDB extends DBSchema {
  settings: { key: string; value: Settings }
  rooms: { key: string; value: Room }
  conversations: { key: string; value: Conversation; indexes: { byRoom: string } }
  messages: { key: string; value: MessageRecord; indexes: { byConversation: string } }
  notes: { key: string; value: Note }
  usage: { key: string; value: UsageRecord; indexes: { byMonth: string } }
}

let dbPromise: Promise<IDBPDatabase<SasuDB>> | null = null

function db() {
  dbPromise ??= openDB<SasuDB>('sasu', 2, {
    upgrade(d, oldVersion, _newVersion, tx) {
      if (oldVersion < 1) {
        d.createObjectStore('settings', { keyPath: 'id' })
        d.createObjectStore('conversations', { keyPath: 'id' })
        d.createObjectStore('messages', { keyPath: 'id' }).createIndex('byConversation', 'conversationId')
        d.createObjectStore('notes', { keyPath: 'id' })
        d.createObjectStore('usage', { keyPath: 'id' }).createIndex('byMonth', 'month')
      }
      // 2: 학습 방 (0.2.0). 예전 대화는 roomId 가 없어 "빠른 질문"으로 남는다.
      if (oldVersion < 2) {
        d.createObjectStore('rooms', { keyPath: 'id' })
        tx.objectStore('conversations').createIndex('byRoom', 'roomId')
      }
    },
  })
  return dbPromise
}

export const newId = () => crypto.randomUUID()

// 네이토 API 기본 지급량 (코디세이 참가자 개인 키). 충전받았다면 설정에서 바꾼다.
export const DEFAULT_MONTHLY_LIMIT = 1_000_000

export function defaultSettings(): Settings {
  return { id: 'main', level: 'junior', goal: '', modeModels: {}, monthlyLimit: DEFAULT_MONTHLY_LIMIT, createdAt: Date.now() }
}

export async function getSettings(): Promise<Settings> {
  const stored = (await (await db()).get('settings', 'main')) ?? {}
  const s = { ...defaultSettings(), ...stored }
  // 직접 고른 한도가 아니면 지금 기본값(100만)을 따른다 (예전 기본값 50만 · 300만이 남아 있지 않게)
  if (!s.limitChosen) s.monthlyLimit = DEFAULT_MONTHLY_LIMIT
  return s
}

export async function saveSettings(s: Settings) {
  await (await db()).put('settings', s)
}

// ---------- 학습 방 ----------
export async function listRooms() {
  const all = await (await db()).getAll('rooms')
  return all.sort((a, b) => b.updatedAt - a.updatedAt)
}

export async function getRoom(id: string) {
  return (await db()).get('rooms', id)
}

export async function saveRoom(r: Room) {
  await (await db()).put('rooms', r)
}

// 방을 지우면 그 방의 대화 · 메시지 · 노트도 함께 지운다.
export async function deleteRoom(id: string) {
  const d = await db()
  const tx = d.transaction(['rooms', 'conversations', 'messages', 'notes'], 'readwrite')
  for (const c of await tx.objectStore('conversations').index('byRoom').getAll(id)) {
    for (const key of await tx.objectStore('messages').index('byConversation').getAllKeys(c.id)) await tx.objectStore('messages').delete(key)
    await tx.objectStore('conversations').delete(c.id)
  }
  for (const n of await tx.objectStore('notes').getAll()) if (n.roomId === id) await tx.objectStore('notes').delete(n.id)
  await tx.objectStore('rooms').delete(id)
  await tx.done
}

// 방이 언제 마지막으로 쓰였는지 (방 목록 정렬용)
export async function touchRoom(id: string) {
  const r = await getRoom(id)
  if (r) await saveRoom({ ...r, updatedAt: Date.now() })
}

export async function listRoomConversations(roomId: string) {
  const all = await (await db()).getAllFromIndex('conversations', 'byRoom', roomId)
  return all.sort((a, b) => a.createdAt - b.createdAt)
}

// 방 하나의 모든 기록 (README 내려받기용)
export async function loadRoomDump(roomId: string) {
  const room = await getRoom(roomId)
  if (!room) return null
  const convs = await listRoomConversations(roomId)
  const conversations = await Promise.all(convs.map(async (conv) => ({ conv, messages: await listMessages(conv.id) })))
  const notes = (await listNotes()).filter((n) => n.roomId === roomId)
  return { room, conversations, notes }
}

export async function listConversations() {
  const all = await (await db()).getAll('conversations')
  return all.sort((a, b) => b.updatedAt - a.updatedAt)
}

export async function getConversation(id: string) {
  return (await db()).get('conversations', id)
}

export async function saveConversation(c: Conversation) {
  await (await db()).put('conversations', c)
}

// 대화 이름 바꾸기: 이름만 바꾸고 순서(updatedAt)는 그대로. 열려 있는 대화 화면에도 알린다
export const CONV_RENAMED = 'sasu:conv-renamed'
export const MAX_TITLE = 60
export function cleanTitle(title: string) {
  return title.replace(/\s+/g, ' ').trim().slice(0, MAX_TITLE)
}
export async function renameConversation(id: string, title: string) {
  const t = cleanTitle(title)
  const c = await getConversation(id)
  if (!c || !t || t === c.title) return c
  const next = { ...c, title: t }
  await saveConversation(next)
  if (typeof window !== 'undefined') window.dispatchEvent(new CustomEvent(CONV_RENAMED, { detail: { id, title: t } }))
  return next
}

export async function deleteConversation(id: string) {
  const d = await db()
  const tx = d.transaction(['conversations', 'messages'], 'readwrite')
  for (const key of await tx.objectStore('messages').index('byConversation').getAllKeys(id)) await tx.objectStore('messages').delete(key)
  await tx.objectStore('conversations').delete(id)
  await tx.done
}

export async function listMessages(conversationId: string) {
  const all = await (await db()).getAllFromIndex('messages', 'byConversation', conversationId)
  return all.sort((a, b) => a.createdAt - b.createdAt)
}

export async function countMessages(conversationId: string) {
  return (await db()).countFromIndex('messages', 'byConversation', conversationId)
}

export async function saveMessage(m: MessageRecord) {
  await (await db()).put('messages', m)
}

export async function listNotes() {
  const all = await (await db()).getAll('notes')
  return all.sort((a, b) => b.updatedAt - a.updatedAt)
}

export async function saveNote(n: Note) {
  await (await db()).put('notes', n)
}

export async function deleteNote(id: string) {
  await (await db()).delete('notes', id)
}

export async function addUsage(u: UsageRecord) {
  await (await db()).put('usage', u)
}

export async function monthUsageRows(month: string) {
  return (await db()).getAllFromIndex('usage', 'byMonth', month)
}

// 이번 달 사용량: 콘솔 숫자로 맞춘 기준점이 있으면 그 뒤로 쓴 양을 더한다
export async function monthUsage(month: string) {
  const [rows, s] = await Promise.all([monthUsageRows(month), getSettings()])
  return syncedUsage(rows, s.usageSync, month)
}

// ---------- 백업 ----------
export const BACKUP_STORES = ['settings', 'rooms', 'conversations', 'messages', 'notes', 'usage'] as const
type BackupStore = (typeof BACKUP_STORES)[number]
export type BackupData = Record<BackupStore, unknown[]>

export async function dumpAll(): Promise<BackupData> {
  const d = await db()
  const out = {} as BackupData
  for (const s of BACKUP_STORES) out[s] = await d.getAll(s)
  return out
}

// 지금 기기의 기록을 모두 지우고 백업 내용으로 바꾼다.
export async function replaceAll(data: BackupData) {
  const d = await db()
  const tx = d.transaction(BACKUP_STORES, 'readwrite')
  for (const s of BACKUP_STORES) await tx.objectStore(s).clear()
  for (const s of BACKUP_STORES) {
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    for (const row of data[s] ?? []) await tx.objectStore(s).put(row as any)
  }
  await tx.done
}

export async function clearAll() {
  const d = await db()
  const tx = d.transaction(BACKUP_STORES, 'readwrite')
  for (const s of BACKUP_STORES) await tx.objectStore(s).clear()
  await tx.done
}
