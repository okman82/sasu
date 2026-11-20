// 사수 알리기: 공유 주소 · 문구 · QR 코드
import qrcode from 'qrcode-generator'

// 내 PC(localhost)에서 열어도 공유는 항상 배포 주소로 한다
export const SHARE_URL = 'https://sasu-eight.vercel.app'
export const SHARE_TITLE = '사수 SASU — 나만의 AI 학습튜터'
export const SHARE_TEXT = '코디세이 API로 쓰는 AI 학습튜터 "사수". 개발 · CS · 서버를 필요할 땐 답으로, 배울 땐 힌트로 가르쳐 줘요. 내 Codyssey API 키로 바로 시작할 수 있어요.'

// QR 코드를 SVG 경로로 만든다 (외부 이미지 · 서버 없이)
export function qrSvgPath(text: string) {
  const qr = qrcode(0, 'M')
  qr.addData(text)
  qr.make()
  const n = qr.getModuleCount()
  let d = ''
  for (let r = 0; r < n; r++) for (let c = 0; c < n; c++) if (qr.isDark(r, c)) d += `M${c} ${r}h1v1h-1z`
  return { size: n, d }
}
