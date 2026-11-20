// v2 기록 동기화: 이 기기(IndexedDB) ↔ 사수 서버(/api/sync, 서버에서 암호화 저장)
// - 디스코드로 로그인한 사람이 "기록 동기화"를 켰을 때만 돈다 (사람마다 이 기기에 동의를 기억).
// - 올리기: 바뀐 항목(outbox)만, 바꾼 시각을 순서로. 받기: 마지막으로 받은 번호(seq) 뒤로 바뀐 것만.
// - 마지막에 바꾼 쪽이 이긴다. 사용량(usage)은 기기마다 따로라 올리지 않는다.
import { currentMe } from './account'
import {
  LOCAL_CHANGE,
  applyRemote,
  clearOutbox,
  countOutbox,
  enqueueAll,
  getOutbox,
  getRecord,
  removeOutbox,
  setChangeTracking,
  type OutboxEntry,
  type RemoteRecord,
} from './db'

export const SYNCED = 'sasu-synced' // detail: { conversations: string[] }
export const SYNC_STATE = 'sasu-sync-state'

export type SyncStatus = 'off' | 'idle' | 'running' | 'login' | 'quota' | 'offline' | 'error'
export interface SyncState {
  status: SyncStatus
  lastAt: number | null
  pending: number
  detail?: string
}

const BATCH = 100 // 한 번에 올리는 항목 수 (서버 상한 200)
const BATCH_CHARS = 3_000_000 // 한 번에 올리는 글자 수 (Vercel 요청 한도 4.5MB 안에서)
const RECORD_CHARS = 1_800_000 // 항목 하나가 이보다 크면 첨부 원문을 줄여 올린다 (서버 상한 200만 자)

const consentKey = (uid: string) => `sasu-sync:${uid}`
const seqKey = (uid: string) => `sasu-sync-seq:${uid}`
const lsGet = (k: string) => {
  try {
    return localStorage.getItem(k)
  } catch {
    return null
  }
}
const lsSet = (k: string, v: string | null) => {
  try {
    if (v === null) localStorage.removeItem(k)
    else localStorage.setItem(k, v)
  } catch {
    /* 저장이 막혀도 이번 창에서는 동작 */
  }
}

let state: SyncState = { status: 'off', lastAt: null, pending: 0 }
const setState = (patch: Partial<SyncState>) => {
  state = { ...state, ...patch }
  if (typeof window !== 'undefined') window.dispatchEvent(new CustomEvent(SYNC_STATE, { detail: state }))
}
export const syncState = () => state

const uid = () => currentMe().user?.id ?? null

// 이 기기에서 이 사람이 동기화를 켰나 ('on' · 'off' · 아직 안 물어봄 null)
export function syncConsent(): 'on' | 'off' | null {
  const u = uid()
  if (!u) return null
  const v = lsGet(consentKey(u))
  return v === 'on' || v === 'off' ? v : null
}

export const syncOn = () => !!(currentMe().enabled && currentMe().user && syncConsent() === 'on')

// 동기화 켜기: uploadExisting 이면 이 기기의 기록을 모두 올릴 목록에 넣는다
export async function enableSync(uploadExisting: boolean) {
  const u = uid()
  if (!u) return
  lsSet(consentKey(u), 'on')
  setChangeTracking(true)
  if (uploadExisting) await enqueueAll()
  setState({ status: 'idle', pending: await countOutbox() })
  void syncNow()
}

export async function disableSync() {
  const u = uid()
  if (u) lsSet(consentKey(u), 'off')
  setChangeTracking(false)
  await clearOutbox()
  setState({ status: 'off', pending: 0 })
}

// 이 기기 기록을 지웠을 때: 서버 기록을 처음부터 다시 받는다
export function resetSyncCursor() {
  const u = uid()
  if (u) lsSet(seqKey(u), null)
}

// 큰 첨부 원문은 줄여서 올린다 (대화 글 · 파일 이름 · 크기는 그대로)
export function shrinkForSync(kind: string, data: unknown): unknown {
  if (kind !== 'message' || !data || typeof data !== 'object') return data
  if (JSON.stringify(data).length <= RECORD_CHARS) return data
  const m = data as { attachments?: { text: string }[] }
  return {
    ...m,
    attachments: m.attachments?.map((a) => ({ ...a, text: `${a.text.slice(0, 20_000)}\n…(동기화하며 줄였어요 — 원문은 처음 붙인 기기에만 있어요)` })),
  }
}

interface PushRecord {
  kind: string
  id: string
  updatedAt: number
  deleted?: boolean
  data?: unknown
}

async function buildBatch(entries: OutboxEntry[]) {
  const records: PushRecord[] = []
  const sent: OutboxEntry[] = []
  let chars = 0
  for (const e of entries) {
    const data = e.deleted ? null : await getRecord(e.kind, e.id)
    const rec: PushRecord = data == null ? { kind: e.kind, id: e.id, updatedAt: e.at, deleted: true } : { kind: e.kind, id: e.id, updatedAt: e.at, data: shrinkForSync(e.kind, data) }
    const size = JSON.stringify(rec).length
    if (records.length && (records.length >= BATCH || chars + size > BATCH_CHARS)) break
    records.push(rec)
    sent.push(e)
    chars += size
  }
  return { records, sent }
}

let running: Promise<SyncState> | null = null

export function syncNow(): Promise<SyncState> {
  if (!syncOn()) return Promise.resolve(state)
  running ??= run().finally(() => {
    running = null
  })
  return running
}

async function run(): Promise<SyncState> {
  const u = uid()!
  setState({ status: 'running', detail: undefined })
  try {
    // 1) 올리기
    for (;;) {
      const entries = await getOutbox(BATCH * 2)
      if (!entries.length) break
      const { records, sent } = await buildBatch(entries)
      const res = await fetch('/api/sync/push', {
        method: 'POST',
        credentials: 'same-origin',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ records }),
      })
      if (res.status === 401) return setFinal('login')
      if (res.status === 413) {
        const err = (await res.json().catch(() => null))?.error
        return setFinal(err === 'quota_exceeded' ? 'quota' : 'error', err)
      }
      if (!res.ok) return setFinal('error', `push ${res.status}`)
      await removeOutbox(sent)
    }
    // 2) 받기
    const touched = new Set<string>()
    let applied = 0
    let since = Number(lsGet(seqKey(u)) ?? 0)
    for (;;) {
      const res = await fetch(`/api/sync/pull?since=${since}`, { credentials: 'same-origin' })
      if (res.status === 401) return setFinal('login')
      if (!res.ok) return setFinal('error', `pull ${res.status}`)
      const page = (await res.json()) as { records: RemoteRecord[]; seq: number; more: boolean }
      const sum = await applyRemote(page.records)
      applied += sum.applied
      sum.conversations.forEach((c) => touched.add(c))
      since = page.seq
      lsSet(seqKey(u), String(since))
      if (!page.more) break
    }
    if (applied && typeof window !== 'undefined') window.dispatchEvent(new CustomEvent(SYNCED, { detail: { conversations: [...touched] } }))
    return setFinal('idle')
  } catch {
    return setFinal('offline')
  }
}

async function setFinal(status: SyncStatus, detail?: string) {
  setState({ status, detail, pending: await countOutbox().catch(() => 0), ...(status === 'idle' && { lastAt: Date.now() }) })
  return state
}

// 앱이 열려 있는 동안: 바뀌면 잠시 뒤 · 1분마다(보이는 동안) · 창으로 돌아오면 · 인터넷이 다시 되면
export function startAutoSync(): () => void {
  if (!syncOn()) return () => {}
  setChangeTracking(true)
  let timer: ReturnType<typeof setTimeout> | null = null
  const soon = () => {
    if (timer) clearTimeout(timer)
    timer = setTimeout(() => void syncNow(), 4000)
  }
  const onVisible = () => document.visibilityState === 'visible' && void syncNow()
  const every = setInterval(() => document.visibilityState === 'visible' && void syncNow(), 60_000)
  window.addEventListener(LOCAL_CHANGE, soon)
  window.addEventListener('focus', onVisible)
  window.addEventListener('online', onVisible)
  document.addEventListener('visibilitychange', onVisible)
  void countOutbox().then((pending) => setState({ status: state.status === 'off' ? 'idle' : state.status, pending }))
  void syncNow()
  return () => {
    if (timer) clearTimeout(timer)
    clearInterval(every)
    window.removeEventListener(LOCAL_CHANGE, soon)
    window.removeEventListener('focus', onVisible)
    window.removeEventListener('online', onVisible)
    document.removeEventListener('visibilitychange', onVisible)
  }
}
