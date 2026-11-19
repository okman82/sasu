// 방문자 수 (첫 화면 표시용): 오늘 방문자 · 누적 방문자 두 숫자만 센다.
// - 저장소: Upstash Redis (Vercel → Storage 에서 연결하면 환경 변수가 자동으로 들어온다)
// - 사람을 구분하는 정보(IP · 쿠키 · 키)는 저장하지 않는다. 숫자만 1 올린다.
// - "하루 한 번" 세기는 브라우저가 맡는다 (오늘 이미 셌으면 count: false 로 숫자만 읽는다)
// - 저장소가 없으면 { enabled: false } 를 돌려주고, 화면은 방문자 칸을 숨긴다.
const PREFIX = 'sasu:visits'
const DAY_TTL = 60 * 60 * 24 * 40 // 날짜별 숫자는 40일 뒤 자동 삭제

// 한국 시간 기준 날짜 (YYYY-MM-DD)
export function kstDay(now = Date.now()) {
  return new Date(now + 9 * 3600_000).toISOString().slice(0, 10)
}

export function visitStore(env = process.env) {
  const url = env.KV_REST_API_URL || env.UPSTASH_REDIS_REST_URL
  const token = env.KV_REST_API_TOKEN || env.UPSTASH_REDIS_REST_TOKEN
  return url && token ? { url: url.replace(/\/$/, ''), token } : null
}

export async function visits({ count, env = process.env, fetchImpl = fetch, now = Date.now() }) {
  const store = visitStore(env)
  if (!store) return { status: 200, body: { enabled: false } }

  const day = kstDay(now)
  const total = `${PREFIX}:total`
  const today = `${PREFIX}:day:${day}`
  const commands = count
    ? [['INCR', total], ['INCR', today], ['EXPIRE', today, String(DAY_TTL)]]
    : [['GET', total], ['GET', today]]

  try {
    const res = await fetchImpl(`${store.url}/pipeline`, {
      method: 'POST',
      headers: { authorization: `Bearer ${store.token}`, 'content-type': 'application/json' },
      body: JSON.stringify(commands),
    })
    if (!res.ok) throw new Error(`store ${res.status}`)
    const out = await res.json()
    const num = (i) => Number(out?.[i]?.result ?? 0) || 0
    console.log('visit', count ? 'count' : 'read', res.status)
    return { status: 200, body: { enabled: true, day, total: num(0), today: num(1) } }
  } catch (e) {
    console.log('visit error', String(e?.message ?? e).slice(0, 80))
    return { status: 200, body: { enabled: false } }
  }
}
