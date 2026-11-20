// v2 서버 암호화 (기획서 14-5 · 방식 A, 봉투 암호화)
// - 사람마다 데이터 열쇠(DEK, 32바이트)를 만들고, 그 DEK 를 서버 비밀 열쇠(KEK, 환경 변수 KEY_ENCRYPTION_KEY)로 잠가 DB 에 둔다.
// - API 키 · 대화 내용은 그 사람의 DEK 로 AES-256-GCM 암호화한다.
// - 덧붙인 데이터(AAD)로 "누구의 · 어떤 항목"인지 묶어, 암호문을 다른 사람 · 다른 항목으로 바꿔치기하면 풀리지 않게 한다.
// - 이 파일은 키 · 평문을 출력(console.log)하지 않는다.
import { createCipheriv, createDecipheriv, createHash, createHmac, randomBytes, timingSafeEqual } from 'node:crypto'
import { gunzipSync, gzipSync } from 'node:zlib'

const VERSION = 'v1'
const b64u = (buf) => Buffer.from(buf).toString('base64url')
const unb64u = (s) => Buffer.from(s, 'base64url')

// KEK: base64 로 적은 32바이트. 아니면 null (v2 를 켜지 않는다)
export function loadKek(env = process.env) {
  const raw = env.KEY_ENCRYPTION_KEY
  if (!raw) return null
  const buf = Buffer.from(raw, 'base64')
  return buf.length === 32 ? buf : null
}

export const newDek = () => randomBytes(32)

// 암호화 → "v1.<iv>.<암호문+태그>"
export function seal(plain, key, aad = '') {
  const iv = randomBytes(12)
  const cipher = createCipheriv('aes-256-gcm', key, iv)
  cipher.setAAD(Buffer.from(aad))
  const ct = Buffer.concat([cipher.update(plain), cipher.final(), cipher.getAuthTag()])
  return `${VERSION}.${b64u(iv)}.${b64u(ct)}`
}

// 복호화. 열쇠 · AAD 가 틀리거나 암호문이 바뀌었으면 예외
export function open(token, key, aad = '') {
  const [v, iv, ct] = String(token).split('.')
  if (v !== VERSION || !iv || !ct) throw new Error('bad_ciphertext')
  const data = unb64u(ct)
  const decipher = createDecipheriv('aes-256-gcm', key, unb64u(iv))
  decipher.setAAD(Buffer.from(aad))
  decipher.setAuthTag(data.subarray(data.length - 16))
  return Buffer.concat([decipher.update(data.subarray(0, data.length - 16)), decipher.final()])
}

export const wrapDek = (dek, kek, userId) => seal(dek, kek, `dek:${userId}`)
export const unwrapDek = (wrapped, kek, userId) => open(wrapped, kek, `dek:${userId}`)

// 글 하나 (API 키 등)
export const sealText = (text, dek, aad) => seal(Buffer.from(text, 'utf8'), dek, aad)
export const openText = (token, dek, aad) => open(token, dek, aad).toString('utf8')

// 기록(JSON): 암호화 전에 압축한다 (글은 3~5배 줄어 Neon 무료 한도를 아낀다)
export const sealJson = (obj, dek, aad) => seal(gzipSync(Buffer.from(JSON.stringify(obj), 'utf8')), dek, aad)
export const openJson = (token, dek, aad) => JSON.parse(gunzipSync(open(token, dek, aad)).toString('utf8'))

export const sha256 = (s) => createHash('sha256').update(s).digest('hex')

// 서명(쿠키용): "<내용>.<HMAC>"
export function sign(value, secret) {
  return `${value}.${createHmac('sha256', secret).update(value).digest('base64url')}`
}
export function unsign(signed, secret) {
  const i = String(signed).lastIndexOf('.')
  if (i < 1) return null
  const value = signed.slice(0, i)
  const expected = Buffer.from(sign(value, secret).slice(i + 1))
  const got = Buffer.from(signed.slice(i + 1))
  return expected.length === got.length && timingSafeEqual(expected, got) ? value : null
}

export const randomId = (bytes = 16) => b64u(randomBytes(bytes))
