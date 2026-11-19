// Word(.docx) · Excel(.xlsx) 에서 글자 · 표를 뽑는다 (첨부파일 2단계).
// 두 형식 모두 "XML 파일을 묶은 zip" 이라, 압축만 풀면(fflate) 글자를 읽을 수 있다. 무거운 라이브러리는 쓰지 않는다.
// 브라우저 DOMParser 대신 작은 XML 토큰 읽기를 써서 테스트(Node)에서도 같은 코드가 돈다.
import { unzipSync, strFromU8 } from 'fflate'

const MAX_ROWS_PER_SHEET = 2_000
const MAX_COLS = 50

type Tok = { type: 'open' | 'close' | 'self'; name: string; attrs: string } | { type: 'text'; text: string }

function decodeXml(s: string) {
  return s
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&apos;/g, "'")
    .replace(/&#x([0-9a-f]+);/gi, (_, h) => String.fromCodePoint(parseInt(h, 16)))
    .replace(/&#(\d+);/g, (_, d) => String.fromCodePoint(Number(d)))
    .replace(/&amp;/g, '&')
}

function* tokens(xml: string): Generator<Tok> {
  const re = /<(\/?)([\w:.-]+)([^>]*?)(\/?)>|<!\[CDATA\[([\s\S]*?)\]\]>|<[?!][^>]*>|([^<]+)/g
  for (const m of xml.matchAll(re)) {
    if (m[2]) yield { type: m[1] ? 'close' : m[4] ? 'self' : 'open', name: m[2], attrs: m[3] ?? '' }
    else if (m[5] !== undefined) yield { type: 'text', text: m[5] }
    else if (m[6] !== undefined) yield { type: 'text', text: decodeXml(m[6]) }
  }
}

const attr = (attrs: string, name: string) => attrs.match(new RegExp(`(?:^|\\s)${name}="([^"]*)"`))?.[1]

function unzip(bytes: Uint8Array) {
  try {
    return unzipSync(bytes)
  } catch {
    throw new Error('파일을 열지 못했어요 (손상됐거나 암호가 걸린 파일일 수 있어요).')
  }
}

const cell = (s: string) => s.replace(/\|/g, '\\|').replace(/\s*\n\s*/g, ' ').trim()

function markdownTable(rows: string[][]) {
  if (!rows.length) return ''
  const width = Math.max(...rows.map((r) => r.length))
  const norm = rows.map((r) => Array.from({ length: width }, (_, i) => cell(r[i] ?? '')))
  const line = (r: string[]) => `| ${r.join(' | ')} |`
  return [line(norm[0]), line(norm[0].map(() => '---')), ...norm.slice(1).map(line)].join('\n')
}

// ---------- Word ----------
// 문단은 한 줄씩, 제목 스타일은 #, 표는 마크다운 표로 바꾼다.
export function docxToText(bytes: Uint8Array) {
  const files = unzip(bytes)
  const doc = files['word/document.xml']
  if (!doc) throw new Error('Word 문서(.docx)가 아니에요.')
  const out: string[] = []
  let para = ''
  let heading = 0
  let tableDepth = 0
  let table: string[][] = []
  let row: string[] = []
  let cellText: string[] = []
  let inText = false

  const endPara = () => {
    const text = para.replace(/[ \t]+$/g, '')
    if (tableDepth > 0) cellText.push(text)
    else if (text.trim()) out.push(heading ? `${'#'.repeat(Math.min(heading, 6))} ${text.trim()}` : text)
    para = ''
    heading = 0
  }

  for (const t of tokens(strFromU8(doc))) {
    if (t.type === 'text') {
      if (inText) para += t.text
      continue
    }
    const n = t.name
    if (n === 'w:t') inText = t.type === 'open'
    else if (t.type !== 'close' && n === 'w:tab') para += '\t'
    else if (t.type !== 'close' && (n === 'w:br' || n === 'w:cr')) para += '\n'
    else if (t.type !== 'close' && n === 'w:pStyle') {
      const m = attr(t.attrs, 'w:val')?.match(/^(?:Heading|heading|제목)\s?(\d)$/)
      if (m) heading = Number(m[1])
      else if (attr(t.attrs, 'w:val') === 'Title') heading = 1
    } else if (n === 'w:p' && t.type === 'close') endPara()
    else if (n === 'w:tbl') {
      if (t.type === 'open') {
        tableDepth++
        if (tableDepth === 1) table = []
      } else if (t.type === 'close') {
        tableDepth--
        if (tableDepth === 0 && table.length) out.push(markdownTable(table))
      }
    } else if (n === 'w:tr' && tableDepth === 1) {
      if (t.type === 'open') row = []
      else if (t.type === 'close') table.push(row)
    } else if (n === 'w:tc' && tableDepth === 1) {
      if (t.type === 'open') cellText = []
      else if (t.type === 'close') row.push(cellText.filter(Boolean).join(' / '))
    }
  }
  return out.join('\n\n')
}

// ---------- Excel ----------
const colIndex = (ref: string) => {
  const letters = ref.match(/^[A-Z]+/)?.[0] ?? 'A'
  let n = 0
  for (const ch of letters) n = n * 26 + (ch.charCodeAt(0) - 64)
  return n - 1
}

function sharedStrings(xml: string | undefined) {
  if (!xml) return []
  const list: string[] = []
  let cur = ''
  let inSi = false
  let inT = false
  let inRph = false // 일본어 후리가나 같은 보조 글자는 뺀다
  for (const t of tokens(xml)) {
    if (t.type === 'text') {
      if (inSi && inT && !inRph) cur += t.text
      continue
    }
    if (t.name === 'si') {
      if (t.type === 'open') (inSi = true), (cur = '')
      else if (t.type === 'close') (inSi = false), list.push(cur)
      else list.push('')
    } else if (t.name === 't') inT = t.type === 'open'
    else if (t.name === 'rPh') inRph = t.type === 'open'
  }
  return list
}

// 시트마다 "## 시트: 이름" + 마크다운 표 (첫 줄을 머리글로). 너무 큰 시트는 앞부분만.
export function xlsxToText(bytes: Uint8Array) {
  const files = unzip(bytes)
  const wb = files['xl/workbook.xml']
  if (!wb) throw new Error('Excel 파일(.xlsx)이 아니에요.')
  const str = (p: string) => (files[p] ? strFromU8(files[p]) : undefined)
  const shared = sharedStrings(str('xl/sharedStrings.xml'))

  // 시트 이름 → 파일 경로 (workbook.xml 의 r:id 를 rels 에서 찾는다)
  const rels = new Map<string, string>()
  for (const t of tokens(str('xl/_rels/workbook.xml.rels') ?? '')) {
    if (t.type !== 'text' && t.name === 'Relationship') {
      const id = attr(t.attrs, 'Id')
      const target = attr(t.attrs, 'Target')
      if (id && target) rels.set(id, target.startsWith('/') ? target.slice(1) : `xl/${target.replace(/^\.\//, '')}`)
    }
  }
  const sheets: { name: string; path: string }[] = []
  for (const t of tokens(strFromU8(wb))) {
    if (t.type !== 'text' && t.name === 'sheet') {
      const name = decodeXml(attr(t.attrs, 'name') ?? '시트')
      const path = rels.get(attr(t.attrs, 'r:id') ?? '')
      if (path) sheets.push({ name, path })
    }
  }

  const out: string[] = []
  for (const sh of sheets) {
    const xml = str(sh.path)
    if (!xml) continue
    const grid: string[][] = []
    let r = -1
    let c = 0
    let type = ''
    let val = ''
    let inV = false
    let truncated = false
    for (const t of tokens(xml)) {
      if (t.type === 'text') {
        if (inV) val += t.text
        continue
      }
      if (t.name === 'row' && t.type !== 'close') {
        r = Number(attr(t.attrs, 'r') ?? r + 2) - 1
        c = 0
      } else if (t.name === 'c') {
        if (t.type === 'close' || t.type === 'self') {
          if (t.type === 'self') {
            type = ''
            val = ''
          }
          if (r >= 0 && r < MAX_ROWS_PER_SHEET && c < MAX_COLS && val !== '') {
            const v = type === 's' ? (shared[Number(val)] ?? '') : type === 'b' ? (val === '1' ? 'TRUE' : 'FALSE') : val
            ;(grid[r] ??= [])[c] = v
          } else if (r >= MAX_ROWS_PER_SHEET) truncated = true
          c++
        } else {
          const ref = attr(t.attrs, 'r')
          if (ref) c = colIndex(ref)
          type = attr(t.attrs, 't') ?? ''
          val = ''
        }
      } else if (t.name === 'v' || (t.name === 't' && type === 'inlineStr')) inV = t.type === 'open'
    }
    const rows = grid.filter(Boolean).map((row) => Array.from(row, (v) => v ?? ''))
    if (!rows.length) continue
    out.push(`## 시트: ${sh.name}`, markdownTable(rows))
    if (truncated) out.push(`(행이 많아 앞 ${MAX_ROWS_PER_SHEET.toLocaleString()}행만 넣었어요)`)
  }
  return out.join('\n\n')
}
