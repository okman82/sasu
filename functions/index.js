// 내 PC 개발용: Firebase Functions 에뮬레이터에서 중계 서버를 띄운다 (npm run emulator).
// 실제 배포는 Vercel 의 api/ 함수들이 같은 http.js → core.js · account.js 를 쓴다.
// 에뮬레이터는 functions/.env 를 읽는다 (DATABASE_URL 이 없으면 v2 는 메모리 저장소로 시험).
import { onRequest } from 'firebase-functions/v2/https'
import { setGlobalOptions } from 'firebase-functions/v2'
import { clientIp, dispatch, send } from './http.js'

setGlobalOptions({ region: 'asia-northeast3', maxInstances: 2 })

// 에뮬레이터에서만 연다 (Firebase 로 배포하지 않는다).
const isEmulator = process.env.FUNCTIONS_EMULATOR === 'true'

export const api = onRequest({ timeoutSeconds: 60 }, async (req, res) => {
  if (!isEmulator) return res.status(403).json({ error: 'emulator_only' })
  // Vite 프록시가 /api/auth/login → /auth/login 으로 넘긴다
  const route = req.path.replace(/^\/+|\/+$/g, '')
  await send(res, await dispatch({ route, method: req.method, query: req.query, body: req.body, headers: req.headers, ip: clientIp(req) }))
})
