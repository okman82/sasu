// 모든 /api 요청의 입구 (Vercel 함수 · 내 PC 에뮬레이터가 함께 쓴다)
// - v1: chat · models · verify · visit → core.js
// - v2: me · key · account · auth/* · sync/* → account.js
// - chat · models 는 헤더의 키(v1 "키만 넣고 쓰기")가 없으면 로그인 세션의 저장된 키(v2)를 쓴다.
import { handleApi } from './core.js'
import { ACCOUNT_ROUTES, dropStoredKey, handleAccount, sessionApiKey } from './account.js'

export async function dispatch({ route, method, query = {}, body, headers = {}, ip = 'unknown', env = process.env, fetchImpl = fetch, store }) {
  if (ACCOUNT_ROUTES.has(route)) return handleAccount({ route, method, query, body, headers, env, fetchImpl, ...(store !== undefined && { store }) })

  if (route === 'chat' || route === 'models') {
    let userKey = headers['x-codyssey-key']
    let viaSession = null
    if (!userKey) {
      viaSession = await sessionApiKey({ headers, env, ...(store !== undefined && { store }) }).catch(() => null)
      userKey = viaSession?.key
    }
    const res = await handleApi({ route, method, body, userKey, ip })
    if (viaSession && res.status === 401 && res.body?.error === 'bad_key') {
      // 서버에 저장된 키가 거절됐다 (폐기 · 변경): 지우고 화면이 다시 등록하게 한다
      await dropStoredKey(viaSession.userId, env, store)
      return { ...res, body: { ...res.body, stored: true } }
    }
    return res
  }

  return handleApi({ route, method, body, userKey: headers['x-codyssey-key'], ip, env, fetchImpl })
}

// 응답 보내기 (Vercel 의 res · Express 의 res 둘 다 같은 모양)
export function send(res, { status, body, headers }) {
  res.setHeader('Cache-Control', 'no-store')
  for (const [k, v] of Object.entries(headers ?? {})) res.setHeader(k, v)
  if (body === undefined) res.status(status).end()
  else res.status(status).json(body)
}

export function clientIp(req) {
  const forwarded = String(req.headers['x-forwarded-for'] ?? '')
  return forwarded.split(',')[0].trim() || req.socket?.remoteAddress || req.ip || 'unknown'
}
