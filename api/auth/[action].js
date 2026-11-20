// Vercel 서버리스 함수: /api/auth/login · /api/auth/callback · /api/auth/logout (v2 디스코드 로그인)
import { clientIp, dispatch, send } from '../../functions/http.js'

const ACTIONS = new Set(['login', 'callback', 'logout'])

export default async function handler(req, res) {
  const action = String(req.query.action ?? '')
  if (!ACTIONS.has(action)) return res.status(404).json({ error: 'not_found' })
  await send(res, await dispatch({ route: `auth/${action}`, method: req.method, query: req.query, body: req.body, headers: req.headers, ip: clientIp(req) }))
}
