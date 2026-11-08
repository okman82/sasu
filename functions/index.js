// 내 PC 개발용: Firebase Functions 에뮬레이터에서 중계 서버를 띄운다 (npm run emulator).
// 실제 배포는 Vercel 의 api/[route].js 가 같은 core.js 를 쓴다.
import { onRequest } from 'firebase-functions/v2/https'
import { setGlobalOptions } from 'firebase-functions/v2'
import { handleApi } from './core.js'

setGlobalOptions({ region: 'asia-northeast3', maxInstances: 2 })

// 에뮬레이터에서만 연다 (Firebase 로 배포하지 않는다).
const isEmulator = process.env.FUNCTIONS_EMULATOR === 'true'

export const api = onRequest({ timeoutSeconds: 60 }, async (req, res) => {
  if (!isEmulator) return res.status(403).json({ error: 'emulator_only' })
  // 에뮬레이터 직접 호출은 /chat, Vite 프록시도 /chat 으로 넘긴다.
  const route = req.path.split('/').filter(Boolean).at(-1) ?? ''
  const { status, body } = await handleApi({
    route,
    method: req.method,
    body: req.body,
    userKey: req.get('x-codyssey-key'),
    ip: req.ip,
  })
  res.status(status).json(body)
})
