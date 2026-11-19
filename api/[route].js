// Vercel 서버리스 함수: /api/chat · /api/models · /api/verify · /api/visit(방문자 수)
// 서버에는 비밀값(Codyssey 키)이 없다. 사용자의 개인 키가 요청 헤더로 왔다가 Codyssey 로 넘어가고 끝난다.
import { handleApi } from '../functions/core.js'

const ROUTES = new Set(['chat', 'models', 'verify', 'visit'])

export default async function handler(req, res) {
  const route = String(req.query.route ?? '')
  if (!ROUTES.has(route)) return res.status(404).json({ error: 'not_found' })

  const forwarded = String(req.headers['x-forwarded-for'] ?? '')
  const ip = forwarded.split(',')[0].trim() || req.socket?.remoteAddress || 'unknown'

  const { status, body } = await handleApi({
    route,
    method: req.method,
    body: req.body,
    userKey: req.headers['x-codyssey-key'], // 개인 키: 넘기기만 하고 저장 · 기록하지 않는다
    ip,
  })
  res.setHeader('Cache-Control', 'no-store')
  res.status(status).json(body)
}
