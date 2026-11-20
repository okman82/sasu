// 학습 기록은 이 브라우저 안(IndexedDB)에 저장한다. (KITA db.ts 에서 가져와 고침)
// v2: 디스코드로 로그인하고 "기록 동기화"를 켜면, 바뀐 항목을 outbox 에 적어 두었다가 서버로 올린다 (sync.ts).
//     동기화를 켜지 않았으면 아무것도 적지 않고, 서버로 보내지 않는다.
import { openDB, type DBSchema, type IDBPDatabase } from 'idb'
import type { Conversation, MessageRecord, Note, Room, Settings, UsageRecord } from './types'
import { syncedUsage } from './usage'

export type SyncKind = 'room' | 'conversation' | 'message' | 'note' | 'settings'
export interface OutboxEntry {
  key: string // `${kind}:${id}`
  kind: SyncKind
  id: string
  at: number // 이 기기에서 바꾼 시각 = 동기화 순서 (마지막에 바꾼 쪽이 이긴다)
  deleted: boolean
}

interface SasuDB extends DBSchema {
  settings: { key: string; value: Settings }
  rooms: { key: string; value: Room }
  conversations: { key: string; value: Conversation; indexes: { byRoom: string } }
  messages: { key: string; value: MessageRecord; indexes: { byConversation: string } }
  notes: { key: string; value: Note }
  usage: { key: string; value: UsageRecord; indexes: { byMonth: string } }
  outbox: { key: string; value: OutboxEntry }
}

// 동기화 항목 ↔ 저장소 (사용량 usage 는 기기마다 따로 세므로 동기화하지 않는다)
export const SYNC_STORES = { room: 'rooms', conversation: 'conversations', message: 'messages', note: 'notes', settings: 'settings' } as const

let dbPromise: Promise<IDBPDatabase<SasuDB>> | null = null

function db() {
  dbPromise ??= openDB<SasuDB>('sasu', 3, {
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
      // 3: v2 기록 동기화 — 서버로 올릴 바뀐 항목
      if (oldVersion < 3) d.createObjectStore('outbox', { keyPath: 'key' })
    },
    // 예전 버전 사수가 다른 창 · 설치한 앱에서 열려 있으면 저장소를 새로 고칠 수 없다 → 화면에 알린다
    blocked() {
      if (typeof window !== 'undefined') window.dispatchEvent(new Event(DB_BLOCKED))
    },
    // 이 창이 새 버전을 막고 있다 (다른 창에서 새 버전을 열었다) → 닫고 새로 연다
    blocking() {
      void dbPromise?.then((d) => d.close())
      dbPromise = null
      if (typeof window !== 'undefined') window.location.reload()
    },
    terminated() {
      dbPromise = null
    },
  })
  return dbPromise
}

export const DB_BLOCKED = 'sasu-db-blocked'

// ---------- 바뀐 항목 적기 (동기화가 켜져 있을 때만) ----------
let tracking = false
export const setChangeTracking = (on: boolean) => {
  tracking = on
}
export const LOCAL_CHANGE = 'sasu-local-change'

async function mark(changes: [SyncKind, string, boolean][]) {
  if (!tracking || !changes.length) return
  const tx = (await db()).transaction('outbox', 'readwrite')
  const at = Date.now()
  for (const [kind, id, deleted] of changes) await tx.store.put({ key: `${kind}:${id}`, kind, id, at, deleted })
  await tx.done
  if (typeof window !== 'undefined') window.dispatchEvent(new Event(LOCAL_CHANGE))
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
  await mark([['settings', 'main', false]])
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
  await mark([['room', r.id, false]])
}

// 방을 지우면 그 방의 대화 · 메시지 · 노트도 함께 지운다.
export async function deleteRoom(id: string) {
  const d = await db()
  const tx = d.transaction(['rooms', 'conversations', 'messages', 'notes'], 'readwrite')
  const gone: [SyncKind, string, boolean][] = []
  for (const c of await tx.objectStore('conversations').index('byRoom').getAll(id)) {
    for (const key of await tx.objectStore('messages').index('byConversation').getAllKeys(c.id)) {
      await tx.objectStore('messages').delete(key)
      gone.push(['message', String(key), true])
    }
    await tx.objectStore('conversations').delete(c.id)
    gone.push(['conversation', c.id, true])
  }
  for (const n of await tx.objectStore('notes').getAll())
    if (n.roomId === id) {
      await tx.objectStore('notes').delete(n.id)
      gone.push(['note', n.id, true])
    }
  await tx.objectStore('rooms').delete(id)
  gone.push(['room', id, true])
  await tx.done
  await mark(gone)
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
  await mark([['conversation', c.id, false]])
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
  return patchConversation(c, { title: t })
}

// 즐겨찾기(별표) 켜고 끄기: 순서(updatedAt)는 그대로
export async function starConversation(id: string, starred: boolean) {
  const c = await getConversation(id)
  if (!c || !!c.starred === starred) return c
  return patchConversation(c, { starred: starred || undefined })
}

async function patchConversation(c: Conversation, patch: Partial<Pick<Conversation, 'title' | 'starred'>>) {
  const next = { ...c, ...patch }
  await saveConversation(next)
  if (typeof window !== 'undefined') window.dispatchEvent(new CustomEvent(CONV_RENAMED, { detail: { id: c.id, patch } }))
  return next
}

export async function deleteConversation(id: string) {
  const d = await db()
  const tx = d.transaction(['conversations', 'messages'], 'readwrite')
  const gone: [SyncKind, string, boolean][] = []
  for (const key of await tx.objectStore('messages').index('byConversation').getAllKeys(id)) {
    await tx.objectStore('messages').delete(key)
    gone.push(['message', String(key), true])
  }
  await tx.objectStore('conversations').delete(id)
  gone.push(['conversation', id, true])
  await tx.done
  await mark(gone)
}


// 대시보드 통계용: 모든 메시지 (이 기기 안에서만 계산)
export async function listAllMessages() {
  return (await db()).getAll('messages')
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
  await mark([['message', m.id, false]])
}

export async function listNotes() {
  const all = await (await db()).getAll('notes')
  return all.sort((a, b) => b.updatedAt - a.updatedAt)
}

export async function saveNote(n: Note) {
  await (await db()).put('notes', n)
  await mark([['note', n.id, false]])
}

export async function deleteNote(id: string) {
  await (await db()).delete('notes', id)
  await mark([['note', id, true]])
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

// 지금 기기의 기록을 모두 지우고 백업 내용으로 바꾼다. (동기화 중이면 가져온 기록을 서버에도 올린다)
export async function replaceAll(data: BackupData) {
  const d = await db()
  const tx = d.transaction(BACKUP_STORES, 'readwrite')
  for (const s of BACKUP_STORES) await tx.objectStore(s).clear()
  for (const s of BACKUP_STORES) {
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    for (const row of data[s] ?? []) await tx.objectStore(s).put(row as any)
  }
  await tx.done
  if (tracking) await enqueueAll()
}

// 이 기기의 기록만 지운다 (서버 기록은 그대로 — 동기화 중이면 다음에 다시 받아온다)
export async function clearAll() {
  const d = await db()
  const tx = d.transaction(['settings', 'rooms', 'conversations', 'messages', 'notes', 'usage', 'outbox'], 'readwrite')
  for (const s of BACKUP_STORES) await tx.objectStore(s).clear()
  await tx.objectStore('outbox').clear()
  await tx.done
}

// ---------- 동기화 (sync.ts 가 쓴다) ----------
export async function getOutbox(limit = 500) {
  return (await (await db()).getAll('outbox')).sort((a, b) => a.at - b.at).slice(0, limit)
}

export async function countOutbox() {
  return (await db()).count('outbox')
}

export async function clearOutbox() {
  await (await db()).clear('outbox')
}

// 올리기에 성공한 항목만 지운다 (그 사이 또 바뀌었으면 남겨서 다음에 다시 올린다)
export async function removeOutbox(sent: OutboxEntry[]) {
  const tx = (await db()).transaction('outbox', 'readwrite')
  for (const e of sent) {
    const now = await tx.store.get(e.key)
    if (now && now.at === e.at) await tx.store.delete(e.key)
  }
  await tx.done
}

export async function getRecord(kind: SyncKind, id: string): Promise<unknown> {
  return (await db()).get(SYNC_STORES[kind], id)
}

// 처음 동기화를 켤 때: 이 기기의 모든 기록을 올릴 목록에 넣는다
export async function enqueueAll() {
  const d = await db()
  const changes: [SyncKind, string, boolean][] = []
  for (const kind of Object.keys(SYNC_STORES) as SyncKind[]) {
    for (const key of await d.getAllKeys(SYNC_STORES[kind])) changes.push([kind, String(key), false])
  }
  const was = tracking
  tracking = true
  await mark(changes)
  tracking = was
  return changes.length
}

export interface RemoteRecord {
  kind: SyncKind
  id: string
  updatedAt: number
  deleted: boolean
  data: unknown
}
export interface ApplySummary {
  applied: number
  conversations: string[] // 내용이 바뀐 대화 (열려 있으면 다시 읽기)
}

// 서버에서 받은 변경을 이 기기에 반영한다 (outbox 에 적지 않는다).
// 이 기기에 아직 안 올린 더 새로운 변경이 있으면 서버 것을 건너뛴다 (마지막에 바꾼 쪽이 이긴다).
export async function applyRemote(records: RemoteRecord[]): Promise<ApplySummary> {
  const d = await db()
  const tx = d.transaction(['settings', 'rooms', 'conversations', 'messages', 'notes', 'outbox'], 'readwrite')
  const outbox = tx.objectStore('outbox')
  const touched = new Set<string>()
  let applied = 0
  for (const r of records) {
    if (!(r.kind in SYNC_STORES)) continue
    const key = `${r.kind}:${r.id}`
    const pending = await outbox.get(key)
    if (pending && pending.at > r.updatedAt) continue // 이 기기의 변경이 더 새롭다
    if (pending) await outbox.delete(key) // 서버 것이 더 새롭다 → 이 기기 변경은 버린다
    const store = tx.objectStore(SYNC_STORES[r.kind])
    if (r.deleted) {
      await store.delete(r.id)
      if (r.kind === 'conversation') {
        for (const k of await tx.objectStore('messages').index('byConversation').getAllKeys(r.id)) await tx.objectStore('messages').delete(k)
        touched.add(r.id)
      }
      if (r.kind === 'message') {
        const m = (r.data as MessageRecord | null) ?? null
        if (m?.conversationId) touched.add(m.conversationId)
      }
      applied++
      continue
    }
    const data = r.data as { id?: string; conversationId?: string } | null
    if (!data || data.id !== r.id) continue // 모양이 이상한 항목은 건너뛴다
    if (r.kind === 'message' && !data.conversationId) continue
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    await store.put(data as any)
    if (r.kind === 'conversation') touched.add(r.id)
    if (r.kind === 'message') touched.add(String(data.conversationId))
    applied++
  }
  await tx.done
  return { applied, conversations: [...touched] }
}
