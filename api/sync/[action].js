// Vercel 서버리스 함수: /api/sync/push · /api/sync/pull (v2 기록 동기화)
import { clientIp, dispatch, send } from '../../functions/http.js'

const ACTIONS = new Set(['push', 'pull'])

export default async function handler(req, res) {
  const action = String(req.query.action ?? '')
  if (!ACTIONS.has(action)) return res.status(404).json({ error: 'not_found' })
  await send(res, await dispatch({ route: `sync/${action}`, method: req.method, query: req.query, body: req.body, headers: req.headers, ip: clientIp(req) }))
}
