// 첨부파일 (1단계: 텍스트 · 코드 파일).
// Codyssey 는 이미지 · PDF 원본을 받지 않는다 (2026-11-11 실측: 6개 모델 모두 400 unsupported_feature).
// 그래서 브라우저에서 파일을 글자로 읽어 질문 뒤에 코드 블록으로 붙여 보낸다. 서버는 바꿀 것이 없다.
import type { Attachment } from './types'

export const MAX_FILE_BYTES = 2_000_000 // 파일 하나 (텍스트 2MB ≈ 한글 70만 자)
export const MAX_FILES = 10

// 확장자 → 코드 블록 언어
const LANGS: Record<string, string> = {
  py: 'python', js: 'javascript', mjs: 'javascript', cjs: 'javascript', jsx: 'jsx', ts: 'typescript', tsx: 'tsx',
  java: 'java', kt: 'kotlin', kts: 'kotlin', c: 'c', h: 'c', cpp: 'cpp', cc: 'cpp', hpp: 'cpp', cs: 'csharp', go: 'go',
  rs: 'rust', rb: 'ruby', php: 'php', swift: 'swift', scala: 'scala', dart: 'dart', r: 'r', lua: 'lua', pl: 'perl',
  sql: 'sql', sh: 'bash', bash: 'bash', zsh: 'bash', ps1: 'powershell', bat: 'bat', cmd: 'bat',
  html: 'html', htm: 'html', css: 'css', scss: 'scss', less: 'less', vue: 'vue', svelte: 'svelte', xml: 'xml', svg: 'xml',
  json: 'json', jsonc: 'json', yaml: 'yaml', yml: 'yaml', toml: 'toml', ini: 'ini', conf: 'nginx', properties: 'properties',
  md: 'markdown', markdown: 'markdown', csv: 'csv', tsv: 'csv', log: 'log', txt: '', gradle: 'groovy', groovy: 'groovy',
  dockerfile: 'dockerfile', makefile: 'makefile', tf: 'hcl', env: 'bash', gitignore: '', editorconfig: 'ini',
}

// 글자가 아닌 파일 (아직 못 읽는다) → 거절할 때 알맞은 안내를 고른다
const LATER = /\.(pdf|docx?|xlsx?|pptx?|hwpx?|odt|ods|rtf)$/i // 2단계 예정
const IMAGE = /\.(png|jpe?g|gif|webp|bmp|ico|heic|tiff?)$/i
const BINARY = /\.(zip|7z|rar|gz|tgz|tar|bz2|xz|exe|dll|so|dylib|bin|class|jar|war|apk|ipa|iso|dmg|msi|mp3|mp4|m4a|mov|avi|mkv|wav|flac|ogg|webm|woff2?|ttf|otf|eot|psd|ai|sketch|fig|db|sqlite|pyc|o|a|lib|wasm)$/i

export function langOf(name: string) {
  const base = name.split(/[\\/]/).pop()!.toLowerCase()
  if (base === 'dockerfile' || base.startsWith('dockerfile.')) return 'dockerfile'
  if (base === 'makefile') return 'makefile'
  if (base.startsWith('.env')) return 'bash'
  const ext = base.includes('.') ? base.split('.').pop()! : ''
  return LANGS[ext] ?? ''
}

// 비밀 파일로 보이는 이름 (.env · 개인 키 · 인증 정보) → 붙이기 전에 경고
export function isSensitiveName(name: string) {
  return /(^|[\\/])\.env(\.|$)|\.(pem|key|p12|pfx|jks|keystore)$|(^|[\\/])id_(rsa|ed25519|ecdsa|dsa)(\.pub)?$|credentials|secrets?\.(json|ya?ml)$|\.npmrc$|\.pgpass$|\.netrc$/i.test(name)
}

export function formatSize(bytes: number) {
  if (bytes < 1024) return `${bytes}B`
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)}KB`
  return `${(bytes / 1024 / 1024).toFixed(1)}MB`
}

// 바이트가 글자 파일인지: 0 바이트(NUL)가 있으면 글자가 아니다
export function hasNul(bytes: Uint8Array) {
  const n = Math.min(bytes.length, 8192)
  for (let i = 0; i < n; i++) if (bytes[i] === 0) return true
  return false
}

const badRatio = (s: string) => (s.length ? (s.match(/�/g)?.length ?? 0) / s.length : 0)

// UTF-8 로 읽고, 깨진 글자가 많으면 EUC-KR(윈도우 한글)로 다시 읽어 더 나은 쪽을 쓴다
export function decodeText(bytes: Uint8Array) {
  const utf8 = new TextDecoder('utf-8').decode(bytes).replace(/^﻿/, '')
  if (badRatio(utf8) < 0.002) return utf8
  try {
    const kr = new TextDecoder('euc-kr').decode(bytes)
    if (badRatio(kr) < badRatio(utf8)) return kr
  } catch {
    /* 이 브라우저가 euc-kr 을 모르면 utf-8 그대로 */
  }
  return utf8
}

export type ReadResult = { ok: true; attachment: Attachment; sensitive: boolean } | { ok: false; name: string; reason: string }

export async function readAttachment(file: File): Promise<ReadResult> {
  const name = file.name || '이름 없는 파일'
  if (LATER.test(name)) return { ok: false, name, reason: 'PDF · Word · Excel 은 아직 못 읽어요 (다음 단계에서 지원 예정). 내용을 복사해 붙여 넣어 주세요.' }
  if (IMAGE.test(name)) return { ok: false, name, reason: '이미지는 아직 보낼 수 없어요 (Codyssey 가 이미지를 받지 않음). 에러 문구는 글자로 복사해 붙여 주세요.' }
  if (BINARY.test(name)) return { ok: false, name, reason: '글자로 된 파일이 아니에요 (압축 · 실행 · 미디어 파일 등).' }
  if (file.size > MAX_FILE_BYTES) return { ok: false, name, reason: `너무 커요 (${formatSize(file.size)}). 파일 하나는 ${formatSize(MAX_FILE_BYTES)}까지예요. 필요한 부분만 잘라 주세요.` }
  const bytes = new Uint8Array(await file.arrayBuffer())
  if (hasNul(bytes)) return { ok: false, name, reason: '글자로 된 파일이 아니에요 (바이너리).' }
  const text = decodeText(bytes)
  if (badRatio(text) > 0.02) return { ok: false, name, reason: '글자를 읽지 못했어요 (알 수 없는 인코딩).' }
  return { ok: true, attachment: { name, size: file.size, text, lang: langOf(name) }, sensitive: isSensitiveName(name) }
}

// 내용 안의 ``` 보다 긴 울타리를 써서 코드 블록이 깨지지 않게 한다
export function fenceFor(text: string) {
  const longest = Math.max(2, ...(text.match(/`+/g) ?? []).map((m) => m.length))
  return '`'.repeat(Math.max(3, longest + 1))
}

export function attachmentBlock(a: Pick<Attachment, 'name' | 'text' | 'lang'>) {
  const f = fenceFor(a.text)
  return `📎 파일: ${a.name}\n${f}${a.lang}\n${a.text.replace(/\n$/, '')}\n${f}`
}

// AI 에게 보낼 한 덩어리: 질문 + 붙인 파일들
export function composeContent(content: string, attachments?: Attachment[]) {
  if (!attachments?.length) return content
  return [content, ...attachments.map(attachmentBlock)].join('\n\n')
}

export const DEFAULT_FILE_QUESTION = '첨부한 파일을 살펴보고 설명해 줘.'
