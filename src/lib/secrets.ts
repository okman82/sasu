// 보내기 전에 비밀값 찾기 (앱 안에서만, 토큰 0). KITA 의 pii.ts 를 개발 공부용으로 바꾼 것.
// 코드 · 로그 · 설정 파일을 붙여 넣다가 API 키나 비밀번호가 함께 나가는 것을 막는다.

export interface SecretHit {
  kind: string
  text: string // 가릴 부분 (값만)
}

const PATTERNS: { kind: string; re: RegExp; group?: number }[] = [
  { kind: '개인 키', re: /-----BEGIN [A-Z ]*PRIVATE KEY-----[\s\S]*?-----END [A-Z ]*PRIVATE KEY-----/g },
  { kind: 'API 키 (OpenAI · Anthropic 형식)', re: /\bsk-(?:proj-|ant-)?[A-Za-z0-9_-]{20,}/g },
  { kind: 'AWS 액세스 키', re: /\b(?:AKIA|ASIA)[0-9A-Z]{16}\b/g },
  { kind: 'GitHub 토큰', re: /\b(?:gh[pousr]_[A-Za-z0-9]{30,}|github_pat_[A-Za-z0-9_]{30,})/g },
  { kind: 'Google API 키', re: /\bAIza[0-9A-Za-z_-]{35}\b/g },
  { kind: 'Slack 토큰', re: /\bxox[baprs]-[A-Za-z0-9-]{10,}/g },
  { kind: 'JWT 토큰', re: /\beyJ[A-Za-z0-9_-]{10,}\.[A-Za-z0-9_-]{10,}\.[A-Za-z0-9_-]{10,}/g },
  // postgres://user:비밀번호@host 처럼 주소 안에 든 비밀번호
  { kind: '접속 주소 속 비밀번호', re: /\b[a-z][a-z0-9+.-]*:\/\/[^\s:@/]+:([^\s@/]{3,})@/gi, group: 1 },
  // PASSWORD=..., "api_key": "...", token: ...
  {
    kind: '비밀번호 · 키 값',
    re: /\b[A-Za-z0-9_]*(?:password|passwd|pwd|secret|api[_-]?key|token|access[_-]?key|private[_-]?key)[A-Za-z0-9_]*["']?\s*[:=]\s*["']?([^\s"',;]{6,})/gi,
    group: 1,
  },
]

// 값처럼 보여도 실제 비밀이 아닌 것 (예시 · 자리표시)
const PLACEHOLDER = /^(?:\*+|x{4,}|your[_-]|<.*>|\$\{|\$[A-Z_]+|process\.env|os\.environ|env\(|example|changeme|여기에|null|undefined|true|false)/i

export function findSecrets(text: string): SecretHit[] {
  const hits: SecretHit[] = []
  for (const { kind, re, group } of PATTERNS) {
    for (const m of text.matchAll(re)) {
      const value = group ? m[group] : m[0]
      if (!value || PLACEHOLDER.test(value)) continue
      if (hits.some((h) => h.text === value || h.text.includes(value) || value.includes(h.text))) continue
      hits.push({ kind, text: value })
    }
  }
  return hits
}

export function maskSecrets(text: string, hits: SecretHit[]) {
  return hits.reduce((t, h) => t.split(h.text).join(h.kind === '개인 키' ? '-----(개인 키 가림)-----' : '***'), text)
}

// 화면에 보여 줄 때는 앞 4자 · 뒤 2자만
export function preview(value: string) {
  const one = value.replace(/\s+/g, ' ')
  return one.length <= 10 ? '***' : `${one.slice(0, 4)}…${one.slice(-2)}`
}
