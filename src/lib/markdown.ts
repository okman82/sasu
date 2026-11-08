// AI 답(마크다운)을 블록으로 나눈다. HTML 로 바꾸지 않고 React 가 그리므로 스크립트가 끼어들 수 없다.
// 지원: 코드 블록(```), 제목(#~###), 목록(- · 1.), 인용(>), 표(|), 가로줄(---), 문단

export type Block =
  | { type: 'code'; lang: string; text: string }
  | { type: 'heading'; level: 1 | 2 | 3; text: string }
  | { type: 'list'; ordered: boolean; items: string[] }
  | { type: 'quote'; text: string }
  | { type: 'table'; head: string[]; rows: string[][] }
  | { type: 'hr' }
  | { type: 'para'; text: string }
  | { type: 'details'; summary: string; blocks: Block[] } // <details><summary>답</summary> … </details> (확인 문제 답 접기)

const splitRow = (line: string) =>
  line
    .trim()
    .replace(/^\|/, '')
    .replace(/\|$/, '')
    .split('|')
    .map((c) => c.trim())

export function parseBlocks(md: string): Block[] {
  const lines = md.replace(/\r\n?/g, '\n').split('\n')
  const out: Block[] = []
  let i = 0
  while (i < lines.length) {
    const line = lines[i]
    const fence = line.match(/^\s*(`{3,}|~{3,})\s*([\w+#.-]*)/)
    if (fence) {
      const close = fence[1]
      const body: string[] = []
      i++
      while (i < lines.length && !lines[i].trim().startsWith(close)) body.push(lines[i++])
      i++ // 닫는 줄 (없으면 끝까지 코드로 본다)
      out.push({ type: 'code', lang: fence[2] ?? '', text: body.join('\n') })
      continue
    }
    if (!line.trim()) {
      i++
      continue
    }
    // HTML 은 그리지 않지만, 접기(<details>)만은 구조로 읽어 React 로 그린다
    if (/^\s*<details>/i.test(line)) {
      const head: string[] = [line]
      i++
      if (!/<\/summary>/i.test(line)) while (i < lines.length && !/<\/summary>/i.test(head[head.length - 1])) head.push(lines[i++])
      const headText = head.join(' ')
      const summary = headText.match(/<summary>([\s\S]*?)<\/summary>/i)?.[1]?.trim() || '자세히'
      const after = headText.replace(/^[\s\S]*?<\/summary>/i, '').trim()
      const body: string[] = after ? [after] : []
      let depth = 1
      while (i < lines.length) {
        if (/^\s*<details>/i.test(lines[i])) depth++
        if (/<\/details>/i.test(lines[i]) && --depth === 0) {
          const rest = lines[i].replace(/<\/details>[\s\S]*$/i, '')
          if (rest.trim()) body.push(rest)
          i++
          break
        }
        body.push(lines[i++])
      }
      out.push({ type: 'details', summary, blocks: parseBlocks(body.join('\n')) })
      continue
    }
    const h = line.match(/^(#{1,6})\s+(.*)$/)
    if (h) {
      out.push({ type: 'heading', level: Math.min(3, h[1].length) as 1 | 2 | 3, text: h[2].replace(/\s+#+\s*$/, '') })
      i++
      continue
    }
    if (/^\s*([-*_])\s*\1\s*\1[\s\-*_]*$/.test(line)) {
      out.push({ type: 'hr' })
      i++
      continue
    }
    if (line.trim().startsWith('|') && i + 1 < lines.length && /^\s*\|?\s*:?-{2,}/.test(lines[i + 1])) {
      const head = splitRow(line)
      i += 2
      const rows: string[][] = []
      while (i < lines.length && lines[i].trim().startsWith('|')) rows.push(splitRow(lines[i++]))
      out.push({ type: 'table', head, rows })
      continue
    }
    if (/^\s*>/.test(line)) {
      const body: string[] = []
      while (i < lines.length && /^\s*>/.test(lines[i])) body.push(lines[i++].replace(/^\s*>\s?/, ''))
      out.push({ type: 'quote', text: body.join('\n') })
      continue
    }
    const item = /^\s*(?:[-*+]|(\d+)[.)])\s+(.*)$/
    const first = line.match(item)
    if (first) {
      const ordered = !!first[1]
      const items: string[] = []
      while (i < lines.length) {
        const m = lines[i].match(item)
        if (m && !!m[1] === ordered) {
          items.push(m[2])
          i++
        } else if (lines[i].trim() && /^\s{2,}/.test(lines[i]) && items.length) {
          items[items.length - 1] += ` ${lines[i].trim()}` // 들여 쓴 이어지는 줄
          i++
        } else break
      }
      out.push({ type: 'list', ordered, items })
      continue
    }
    const body: string[] = []
    while (
      i < lines.length &&
      lines[i].trim() &&
      !/^\s*(`{3,}|~{3,})/.test(lines[i]) &&
      !/^#{1,6}\s/.test(lines[i]) &&
      !/^\s*>/.test(lines[i]) &&
      !/^\s*(?:[-*+]|\d+[.)])\s+/.test(lines[i]) &&
      !/^\s*<details>/i.test(lines[i]) &&
      !lines[i].trim().startsWith('|')
    ) {
      body.push(lines[i++])
    }
    if (!body.length) body.push(lines[i++]) // 안전장치: 어떤 규칙에도 안 맞는 줄
    out.push({ type: 'para', text: body.join('\n') })
  }
  return out
}

export type Inline =
  | { type: 'text'; text: string }
  | { type: 'code'; text: string }
  | { type: 'bold'; text: string }
  | { type: 'italic'; text: string }
  | { type: 'link'; text: string; href: string }

// 한 줄 안의 `코드`, **굵게**, *기울임*, [글](https://…)
export function parseInline(text: string): Inline[] {
  const re = /`([^`]+)`|\*\*([^*]+)\*\*|\[([^\]]+)\]\((https?:\/\/[^\s)]+)\)|(?<![\w*])\*([^*\s][^*]*)\*(?!\w)/g
  const out: Inline[] = []
  let last = 0
  for (const m of text.matchAll(re)) {
    if (m.index > last) out.push({ type: 'text', text: text.slice(last, m.index) })
    if (m[1] !== undefined) out.push({ type: 'code', text: m[1] })
    else if (m[2] !== undefined) out.push({ type: 'bold', text: m[2] })
    else if (m[3] !== undefined) out.push({ type: 'link', text: m[3], href: m[4] })
    else out.push({ type: 'italic', text: m[5] })
    last = m.index + m[0].length
  }
  if (last < text.length) out.push({ type: 'text', text: text.slice(last) })
  return out
}
