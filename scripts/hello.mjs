// S0: 키가 맞는지, Codyssey 모델 목록이 사수 정보표(functions/models.json)와 맞는지 본다. (토큰 거의 안 씀)
// 사용법: npm run s0:hello  [--chat]  (--chat 이면 gpt-5.4-mini 로 "안녕" 한 번)
import { readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'

const BASE = 'https://copa.codyssey.kr'
const here = (p) => fileURLToPath(new URL(p, import.meta.url))

function loadKey() {
  let text = ''
  try {
    text = readFileSync(here('../functions/.env'), 'utf8')
  } catch {
    throw new Error('functions/.env 파일이 없어요. functions/.env.example 을 복사해 키를 넣어 주세요.')
  }
  const line = text.split(/\r?\n/).find((l) => l.startsWith('CODYSSEY_API_KEY='))
  const key = line?.slice('CODYSSEY_API_KEY='.length).trim() ?? ''
  if (!key || key.startsWith('여기에')) throw new Error('functions/.env 에 CODYSSEY_API_KEY 를 넣어 주세요.')
  return key
}

async function call(key, method, path, body) {
  const started = Date.now()
  const res = await fetch(`${BASE}${path}`, {
    method,
    headers: { authorization: `Bearer ${key}`, 'content-type': 'application/json' },
    body: body ? JSON.stringify(body) : undefined,
  })
  const data = await res.json().catch(() => ({}))
  return { ok: res.ok, status: res.status, data, ms: Date.now() - started }
}

const key = loadKey()
const table = JSON.parse(readFileSync(here('../functions/models.json'), 'utf8')).chat.map((m) => m.id)

const models = await call(key, 'GET', '/v1/models')
if (!models.ok) {
  console.log(`모델 목록 실패 ${models.status}: ${JSON.stringify(models.data).slice(0, 300)}`)
  process.exit(1)
}
const ids = (models.data.data ?? []).map((m) => m.id)
console.log(`Codyssey 모델 ${ids.length}개: ${ids.join(', ')}`)
console.log(`정보표에 있는데 Codyssey 에 없음: ${table.filter((id) => !ids.includes(id)).join(', ') || '없음'}`)
console.log(`Codyssey 에 있는데 정보표에 없음: ${ids.filter((id) => !table.includes(id)).join(', ') || '없음'}`)

if (process.argv.includes('--chat')) {
  const chat = await call(key, 'POST', '/v1/chat/completions', {
    model: 'gpt-5.4-mini',
    messages: [{ role: 'user', content: '한 문장으로 인사해 주세요.' }],
    max_completion_tokens: 60,
  })
  console.log(chat.ok ? `채팅 ok · ${chat.ms}ms · ${chat.data.choices?.[0]?.message?.content}` : `채팅 실패 ${chat.status}`)
}
