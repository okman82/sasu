// v2 DB 상태 보기 (시험용): 사람 수 · 로그인 · 저장된 키 · 동기화 기록 수와 시각만 보여 준다.
// 이름 · 디스코드 ID · 키 · 내용 · 접속 주소는 출력하지 않는다.
// 사용: node scripts/db-status.mjs
import { readFileSync } from 'node:fs'
import { neon } from '@neondatabase/serverless'

const env = Object.fromEntries(
  readFileSync(new URL('../functions/.env', import.meta.url), 'utf8')
    .split(/\r?\n/)
    .filter((l) => /^[A-Z_]+=/.test(l))
    .map((l) => [l.slice(0, l.indexOf('=')), l.slice(l.indexOf('=') + 1).trim().replace(/^['"]|['"]$/g, '')]),
)
const sql = neon(process.env.DATABASE_URL || env.DATABASE_URL)

const users = await sql`select created_at, roles_checked_at, privacy_version, privacy_at, (key_ct is not null) as has_key
  from users u left join user_keys k on k.user_id = u.id order by created_at`
const sessions = await sql`select count(*)::int as n, count(*) filter (where expires_at > now())::int as live from sessions`
const records = await sql`select kind, count(*)::int as n, count(*) filter (where deleted)::int as gone, coalesce(sum(size),0)::int as bytes from records group by kind order by kind`
const t = (v) => (v ? new Date(v).toLocaleString('ko-KR') : '-')
console.log(`사람 ${users.length}명`)
users.forEach((u, i) => console.log(`  ${i + 1}. 가입 ${t(u.created_at)} · 역할 확인 ${t(u.roles_checked_at)} · 개인정보 동의 ${u.privacy_version ?? '-'} (${t(u.privacy_at)}) · 서버 키 ${u.has_key ? '있음' : '없음'}`))
console.log(`로그인 세션 ${sessions[0].n}개 (유효 ${sessions[0].live}개)`)
console.log(records.length ? `동기화 기록: ${records.map((r) => `${r.kind} ${r.n}${r.gone ? `(지움 ${r.gone})` : ''}`).join(' · ')} · 합계 ${(records.reduce((s, r) => s + r.bytes, 0) / 1024).toFixed(1)}KB` : '동기화 기록 없음')
