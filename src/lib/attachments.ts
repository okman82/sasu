// 첨부파일 (1단계: 텍스트 · 코드 파일).
// Codyssey 는 이미지 · PDF 원본을 받지 않는다 (2026-11-11 실측: 6개 모델 모두 400 unsupported_feature).
// 그래서 브라우저에서 파일을 글자로 읽어 질문 뒤에 코드 블록으로 붙여 보낸다. 서버는 바꿀 것이 없다.
import type { Attachment } from './types'

export const MAX_FILE_BYTES = 2_000_000 // 텍스트 파일 하나 (2MB ≈ 한글 70만 자)
export const MAX_DOC_BYTES = 20_000_000 // PDF · Word · Excel 하나 (그림이 많아 파일이 커도 글자만 뽑는다)
export const MAX_DOC_CHARS = 400_000 // 문서에서 뽑은 글자 상한 (요청 상한 약 100만 자 안에서 질문 · 대화 몫을 남긴다)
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

// 2단계: 글자를 뽑아 붙이는 문서
const DOCS = /\.(pdf|docx|xlsx)$/i
// 글자가 아닌 파일 (아직 못 읽는다) → 거절할 때 알맞은 안내를 고른다
const OLD_OFFICE = /\.(doc|xls|ppt)$/i // 예전 형식
const LATER = /\.(pptx|hwpx?|odt|ods|odp|rtf|pages|numbers|key)$/i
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

// 다시 저장하면 읽을 수 있는 PDF 일 때 화면에 "PDF로 저장" 방법을 함께 보여 준다
export interface ResaveHelp {
  msPrint: boolean // Microsoft Print to PDF 로 만든 파일 (글자를 모양으로 바꿔 저장하는 방식)
}
export type ReadResult =
  | { ok: true; attachment: Attachment; sensitive: boolean }
  | { ok: false; name: string; reason: string; resave?: ResaveHelp; diag?: string }

export const isMsPrint = (producer?: string) => /microsoft.*print\s*to\s*pdf/i.test(producer ?? '')

export async function readAttachment(file: File): Promise<ReadResult> {
  const name = file.name || '이름 없는 파일'
  if (DOCS.test(name)) return readDocument(file, name)
  if (OLD_OFFICE.test(name)) return { ok: false, name, reason: '예전 형식(.doc · .xls · .ppt)은 못 읽어요. Word · Excel 에서 새 형식(.docx · .xlsx)으로 저장해서 붙여 주세요.' }
  if (LATER.test(name)) return { ok: false, name, reason: '이 문서 형식(한글 · PowerPoint 등)은 아직 못 읽어요. PDF 로 저장하거나 내용을 복사해 붙여 주세요.' }
  if (IMAGE.test(name)) return { ok: false, name, reason: '이미지는 아직 보낼 수 없어요 (Codyssey 가 이미지를 받지 않음). 에러 문구는 글자로 복사해 붙여 주세요.' }
  if (BINARY.test(name)) return { ok: false, name, reason: '글자로 된 파일이 아니에요 (압축 · 실행 · 미디어 파일 등).' }
  if (file.size > MAX_FILE_BYTES) return { ok: false, name, reason: `너무 커요 (${formatSize(file.size)}). 파일 하나는 ${formatSize(MAX_FILE_BYTES)}까지예요. 필요한 부분만 잘라 주세요.` }
  const bytes = new Uint8Array(await file.arrayBuffer())
  if (hasNul(bytes)) return { ok: false, name, reason: '글자로 된 파일이 아니에요 (바이너리).' }
  const text = decodeText(bytes)
  if (badRatio(text) > 0.02) return { ok: false, name, reason: '글자를 읽지 못했어요 (알 수 없는 인코딩).' }
  return { ok: true, attachment: { name, size: file.size, text, lang: langOf(name) }, sensitive: isSensitiveName(name) }
}

// PDF · Word · Excel: 글자(와 표)를 뽑아 텍스트 첨부로 만든다. 읽는 코드는 이런 파일을 붙일 때만 불러온다.
async function readDocument(file: File, name: string): Promise<ReadResult> {
  if (file.size > MAX_DOC_BYTES) return { ok: false, name, reason: `너무 커요 (${formatSize(file.size)}). 문서 하나는 ${formatSize(MAX_DOC_BYTES)}까지예요.` }
  const bytes = new Uint8Array(await file.arrayBuffer())
  const ext = name.split('.').pop()!.toLowerCase()
  let text = ''
  let detail = ''
  try {
    if (ext === 'pdf') {
      const { pdfToText } = await import('./pdf')
      const r = await pdfToText(bytes)
      const diag = r.diag ? `${r.diag} · ${browserName()}` : undefined
      if (r.unreadable)
        return { ok: false, name, reason: '이 브라우저에서 PDF 의 글꼴을 읽지 못했어요. 브라우저를 최신으로 업데이트하거나 PC 크롬에서 다시 붙여 주세요.', diag }
      if (r.outlined)
        return { ok: false, name, reason: '글자가 "모양(선)"으로 그려진 PDF 라서 글자를 읽을 수 없어요.', resave: { msPrint: isMsPrint(r.producer) }, diag }
      if (r.scanned)
        return { ok: false, name, reason: '글자가 없는 PDF 예요 (스캔한 그림이거나 글자가 그림으로 들어 있음).', resave: { msPrint: isMsPrint(r.producer) }, diag }
      text = r.text
      detail = `${r.pages}쪽 · 글자만`
    } else {
      const office = await import('./office')
      text = ext === 'docx' ? office.docxToText(bytes) : office.xlsxToText(bytes)
      if (ext === 'xlsx') {
        const sheets = (text.match(/^## 시트: /gm) ?? []).length
        detail = `시트 ${sheets}개 · 표`
      } else detail = '글자 · 표'
    }
  } catch (e) {
    return { ok: false, name, reason: e instanceof Error ? e.message : '문서를 읽지 못했어요.' }
  }
  if (!text.trim()) return { ok: false, name, reason: '문서에서 읽을 글자가 없어요.' }
  if (text.length > MAX_DOC_CHARS) {
    text = `${text.slice(0, MAX_DOC_CHARS)}\n\n(문서가 길어 앞부분 ${MAX_DOC_CHARS.toLocaleString()}자만 넣었어요)`
    detail += ' · 앞부분만'
  }
  return { ok: true, attachment: { name, size: file.size, text, lang: ext === 'pdf' ? '' : 'markdown', detail }, sensitive: isSensitiveName(name) }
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

// 진단 문구용 브라우저 이름 · 버전 (예: Chrome 157 · Android) — 서버로 보내지 않고 화면에만 보인다
function browserName() {
  const ua = typeof navigator === 'undefined' ? '' : navigator.userAgent
  const m = ua.match(/(SamsungBrowser|Whale|Edg|OPR|Firefox|Chrome|Version)\/(\d+)/)
  const name = m ? ({ Edg: 'Edge', OPR: 'Opera', Version: 'Safari' } as Record<string, string>)[m[1]] ?? m[1] : '알 수 없는 브라우저'
  const os = /Android/.test(ua) ? 'Android' : /iPhone|iPad/.test(ua) ? 'iOS' : /Windows/.test(ua) ? 'Windows' : /Mac/.test(ua) ? 'Mac' : ''
  return [m ? `${name} ${m[2]}` : name, os].filter(Boolean).join(' · ')
}
