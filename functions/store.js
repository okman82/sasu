// v2 저장소: Neon Postgres (배포 · DATABASE_URL 이 있을 때) 또는 메모리 (테스트 · 내 PC 에뮬레이터에서 DB 없이 시험할 때).
// 두 구현은 같은 함수 모양을 가진다. 저장하는 키 · 내용은 이미 암호화된 값이다 (crypto.js).
import { neon } from '@neondatabase/serverless'

export const KINDS = new Set(['room', 'conversation', 'message', 'note', 'settings'])

// DATABASE_URL 이 있으면 Neon. 없으면 에뮬레이터 · 테스트에서만 메모리 (서버리스 배포에서 메모리는 인스턴스마다 달라 쓰지 않는다)
let memory = null
export function storeFor(env = process.env) {
  if (env.DATABASE_URL) return neonStore(env.DATABASE_URL)
  if (env.FUNCTIONS_EMULATOR === 'true' || env.SASU_MEMORY_STORE === '1') return (memory ??= memoryStore())
  return null
}

const ms = (d) => (d instanceof Date ? d.getTime() : new Date(d).getTime())

export function neonStore(url) {
  const sql = neon(url)
  return {
    kind: 'neon',
    async getUserByDiscord(discordId) {
      const [u] = await sql`select id, discord_id, name, avatar, dek from users where discord_id = ${discordId}`
      return u ? { id: u.id, discordId: u.discord_id, name: u.name, avatar: u.avatar, dek: u.dek } : null
    },
    async getUser(id) {
      const [u] = await sql`select id, discord_id, name, avatar, dek from users where id = ${id}`
      return u ? { id: u.id, discordId: u.discord_id, name: u.name, avatar: u.avatar, dek: u.dek } : null
    },
    async createUser({ id, discordId, name, avatar, dek, privacyVersion }) {
      await sql`insert into users (id, discord_id, name, avatar, dek, roles_checked_at, privacy_version, privacy_at)
                values (${id}, ${discordId}, ${name}, ${avatar}, ${dek}, now(), ${privacyVersion ?? null}, now())`
    },
    async touchUser(id, { name, avatar, privacyVersion }) {
      await sql`update users set name = ${name}, avatar = ${avatar}, roles_checked_at = now(),
                privacy_version = coalesce(${privacyVersion ?? null}, privacy_version),
                privacy_at = case when ${privacyVersion ?? null}::text is null then privacy_at else now() end
                where id = ${id}`
    },
    async getPrivacy(id) {
      const [u] = await sql`select privacy_version, privacy_at from users where id = ${id}`
      return u ? { version: u.privacy_version, at: u.privacy_at ? ms(u.privacy_at) : null } : null
    },
    async deleteUser(id) {
      await sql`delete from users where id = ${id}`
    },
    async createSession({ idHash, userId, expiresAt, device }) {
      await sql`delete from sessions where expires_at < now()` // 끝난 로그인 기록은 남겨 두지 않는다
      await sql`insert into sessions (id_hash, user_id, expires_at, device) values (${idHash}, ${userId}, ${new Date(expiresAt)}, ${device})`
    },
    async getSession(idHash) {
      const [s] = await sql`update sessions set last_used_at = now() where id_hash = ${idHash} and expires_at > now() returning user_id, expires_at`
      return s ? { userId: s.user_id, expiresAt: ms(s.expires_at) } : null
    },
    async deleteSession(idHash) {
      await sql`delete from sessions where id_hash = ${idHash}`
    },
    async deleteUserSessions(userId) {
      await sql`delete from sessions where user_id = ${userId}`
    },
    async putKey(userId, { keyCt, hint }) {
      await sql`insert into user_keys (user_id, key_ct, hint, verified_at) values (${userId}, ${keyCt}, ${hint}, now())
                on conflict (user_id) do update set key_ct = excluded.key_ct, hint = excluded.hint, verified_at = now()`
    },
    async getKey(userId) {
      const [k] = await sql`select key_ct, hint from user_keys where user_id = ${userId}`
      return k ? { keyCt: k.key_ct, hint: k.hint } : null
    },
    async deleteKey(userId) {
      await sql`delete from user_keys where user_id = ${userId}`
    },
    async usage(userId) {
      const [r] = await sql`select coalesce(sum(size), 0)::bigint as bytes, count(*)::int as n from records where user_id = ${userId} and not deleted`
      return { bytes: Number(r.bytes), records: r.n }
    },
    // 마지막에 바꾼 쪽이 이긴다: 서버에 있는 것보다 updated_at 이 같거나 새로울 때만 덮어쓴다
    async pushRecords(userId, rows) {
      if (!rows.length) return
      await sql.transaction(
        rows.map(
          (r) => sql`insert into records (user_id, kind, id, updated_at, deleted, payload, size)
                     values (${userId}, ${r.kind}, ${r.id}, ${r.updatedAt}, ${r.deleted}, ${r.payload}, ${r.size})
                     on conflict (user_id, kind, id) do update
                       set updated_at = excluded.updated_at, deleted = excluded.deleted, payload = excluded.payload,
                           size = excluded.size, seq = nextval('sync_seq')
                       where records.updated_at <= excluded.updated_at`,
        ),
      )
    },
    async pullRecords(userId, since, limit) {
      const rows = await sql`select kind, id, updated_at, deleted, payload, seq from records
                             where user_id = ${userId} and seq > ${since} order by seq limit ${limit}`
      return rows.map((r) => ({ kind: r.kind, id: r.id, updatedAt: Number(r.updated_at), deleted: r.deleted, payload: r.payload, seq: Number(r.seq) }))
    },
  }
}

export function memoryStore() {
  const users = new Map()
  const sessions = new Map()
  const keys = new Map()
  const records = new Map() // `${userId} ${kind} ${id}` → row
  let seq = 0
  return {
    kind: 'memory',
    async getUserByDiscord(discordId) {
      return [...users.values()].find((u) => u.discordId === discordId) ?? null
    },
    async getUser(id) {
      return users.get(id) ?? null
    },
    async createUser(u) {
      users.set(u.id, { ...u, privacyAt: Date.now() })
    },
    async touchUser(id, { name, avatar, privacyVersion }) {
      const u = users.get(id)
      if (u) Object.assign(u, { name, avatar }, privacyVersion && { privacyVersion, privacyAt: Date.now() })
    },
    async getPrivacy(id) {
      const u = users.get(id)
      return u ? { version: u.privacyVersion ?? null, at: u.privacyAt ?? null } : null
    },
    async deleteUser(id) {
      users.delete(id)
      keys.delete(id)
      for (const [k, s] of sessions) if (s.userId === id) sessions.delete(k)
      for (const [k, r] of records) if (r.userId === id) records.delete(k)
    },
    async createSession(s) {
      for (const [k, v] of sessions) if (v.expiresAt <= Date.now()) sessions.delete(k)
      sessions.set(s.idHash, { ...s })
    },
    async getSession(idHash) {
      const s = sessions.get(idHash)
      return s && s.expiresAt > Date.now() ? { userId: s.userId, expiresAt: s.expiresAt } : null
    },
    async deleteSession(idHash) {
      sessions.delete(idHash)
    },
    async deleteUserSessions(userId) {
      for (const [k, s] of sessions) if (s.userId === userId) sessions.delete(k)
    },
    async putKey(userId, k) {
      keys.set(userId, { ...k })
    },
    async getKey(userId) {
      return keys.get(userId) ?? null
    },
    async deleteKey(userId) {
      keys.delete(userId)
    },
    async usage(userId) {
      let bytes = 0
      let n = 0
      for (const r of records.values()) if (r.userId === userId && !r.deleted) (bytes += r.size), n++
      return { bytes, records: n }
    },
    async pushRecords(userId, rows) {
      for (const r of rows) {
        const k = `${userId} ${r.kind} ${r.id}`
        const old = records.get(k)
        if (old && old.updatedAt > r.updatedAt) continue
        records.set(k, { ...r, userId, seq: ++seq })
      }
    },
    async pullRecords(userId, since, limit) {
      return [...records.values()]
        .filter((r) => r.userId === userId && r.seq > since)
        .sort((a, b) => a.seq - b.seq)
        .slice(0, limit)
        .map(({ kind, id, updatedAt, deleted, payload, seq }) => ({ kind, id, updatedAt, deleted, payload, seq }))
    },
  }
}
