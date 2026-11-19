// PDF 에서 글자를 뽑는다 (첨부파일 2단계). pdf.js 는 PDF 를 붙일 때만 불러온다 (앱 처음 열 때는 안 받음).
// 워커 파일도 앱과 같은 주소에서 받으므로 CSP(script-src 'self')를 바꾸지 않는다.
const MAX_PAGES = 300

export interface PdfText {
  text: string
  pages: number
  readPages: number
  scanned: boolean // 글자가 거의 없음 (스캔한 그림 PDF)
}

export async function pdfToText(bytes: Uint8Array): Promise<PdfText> {
  const pdfjs = await import('pdfjs-dist')
  const { default: workerSrc } = await import('pdfjs-dist/build/pdf.worker.min.mjs?url')
  pdfjs.GlobalWorkerOptions.workerSrc = workerSrc
  // 글자만 뽑으므로 글꼴은 불러오지 않는다 (v6 은 eval 을 쓰지 않아 CSP 와도 맞다)
  // 한글 PDF 용 문자표(cMap)는 앱 주소의 /pdfjs/cmaps/ 에서 필요한 것만 받는다 (scripts/copy-pdf-cmaps.mjs)
  const task = pdfjs.getDocument({
    data: bytes,
    disableFontFace: true,
    useSystemFonts: false,
    cMapUrl: '/pdfjs/cmaps/',
    cMapPacked: true,
  })
  let doc
  try {
    doc = await task.promise
  } catch (e) {
    const name = (e as { name?: string })?.name
    if (name === 'PasswordException') throw new Error('암호가 걸린 PDF 는 열 수 없어요. 암호를 풀고 다시 붙여 주세요.')
    throw new Error('PDF 를 열지 못했어요 (손상된 파일일 수 있어요).')
  }
  const readPages = Math.min(doc.numPages, MAX_PAGES)
  const parts: string[] = []
  let chars = 0
  for (let p = 1; p <= readPages; p++) {
    const page = await doc.getPage(p)
    const content = await page.getTextContent()
    let line = ''
    const lines: string[] = []
    for (const item of content.items) {
      if (!('str' in item)) continue
      line += item.str
      if (item.hasEOL) {
        lines.push(line)
        line = ''
      }
    }
    if (line) lines.push(line)
    const text = lines.join('\n').replace(/[ \t]+\n/g, '\n').trim()
    chars += text.replace(/\s/g, '').length
    parts.push(`--- ${p}쪽 ---\n${text}`)
  }
  const total = doc.numPages
  await task.destroy()
  const text = parts.join('\n\n') + (total > readPages ? `\n\n(쪽이 많아 앞 ${readPages}쪽만 넣었어요 · 전체 ${total}쪽)` : '')
  return { text, pages: total, readPages, scanned: chars < readPages * 15 }
}
