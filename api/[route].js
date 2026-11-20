// Vercel 서버리스 함수: /api/chat · /api/models · /api/verify · /api/visit(방문자 수) · /api/me · /api/key · /api/account (v2)
// v1(키만 넣고 쓰기): 사용자의 개인 키가 요청 헤더로 왔다가 Codyssey 로 넘어가고 끝난다 (저장하지 않음).
// v2(디스코드 로그인): 세션으로 서버에 암호화해 둔 키를 꺼내 쓴다 (functions/account.js).
import { clientIp, dispatch, send } from '../functions/http.js'

const ROUTES = new Set(['chat', 'models', 'verify', 'visit', 'me', 'key', 'account'])

export default async function handler(req, res) {
  const route = String(req.query.route ?? '')
  if (!ROUTES.has(route)) return res.status(404).json({ error: 'not_found' })
  await send(res, await dispatch({ route, method: req.method, query: req.query, body: req.body, headers: req.headers, ip: clientIp(req) }))
}
