// v2 DB 표 만들기: functions/schema.sql 을 Neon 에 적용한다 (여러 번 돌려도 안전).
// 사용: npm run db:init   (functions/.env 의 DATABASE_URL 사용 — 개발용 브랜치 주소를 넣어 시험한다)
// 접속 주소 · 비밀값은 출력하지 않는다.
import { readFileSync } from 'node:fs'
import { neon } from '@neondatabase/serverless'

const env = Object.fromEntries(
  readFileSync(new URL('../functions/.env', import.meta.url), 'utf8')
    .split(/\r?\n/)
    .filter((l) => /^[A-Z_]+=/.test(l))
    .map((l) => [l.slice(0, l.indexOf('=')), l.slice(l.indexOf('=') + 1).trim().replace(/^['"]|['"]$/g, '')]),
)
const url = process.env.DATABASE_URL || env.DATABASE_URL
if (!url) {
  console.error('DATABASE_URL 이 없어요. functions/.env 에 Neon 접속 주소를 넣어 주세요.')
  process.exit(1)
}

const sql = neon(url)
const statements = readFileSync(new URL('../functions/schema.sql', import.meta.url), 'utf8')
  .split('\n')
  .filter((l) => !l.trim().startsWith('--'))
  .join('\n')
  .split(';')
  .map((s) => s.trim())
  .filter(Boolean)

for (const s of statements) await sql.query(s)
const tables = await sql`select table_name from information_schema.tables where table_schema = 'public' order by table_name`
console.log('v2 표 준비 완료:', tables.map((t) => t.table_name).join(', '))
