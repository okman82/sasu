// PDF 에서 글자를 뽑는다 (첨부파일 2단계). pdf.js 는 PDF 를 붙일 때만 불러온다 (앱 처음 열 때는 안 받음).
// 워커 파일도 앱과 같은 주소에서 받으므로 CSP(script-src 'self')를 바꾸지 않는다.
const MAX_PAGES = 300

export interface PdfText {
  text: string
  pages: number
  readPages: number
  scanned: boolean // 글자 조각 자체가 거의 없음 (스캔한 그림 PDF)
  unreadable: boolean // 글자 조각은 있는데 내용이 비어 있음 (이 브라우저가 글꼴을 풀지 못함)
  outlined: boolean // 글자가 "모양(선)"으로 그려져 글자 정보가 없음 (예: Microsoft Print to PDF 로 인쇄한 웹 페이지)
  producer?: string // 글자가 적을 때만: 이 PDF 를 만든 프로그램
  diag?: string // 글자가 적을 때만: 숫자와 pdf.js 가 숨긴 오류 (원인 찾기용)
}

export async function pdfToText(bytes: Uint8Array): Promise<PdfText> {
  // legacy 판을 쓴다: 기본 판은 아주 최신 브라우저 기능(Promise.try · toHex 등)을 대체 코드 없이 써서
  // 오래된 · 휴대폰 브라우저에서는 PDF 를 아예 열지 못한다. legacy 판은 대체 코드를 품고 있다.
  const pdfjs = await import('pdfjs-dist/legacy/build/pdf.mjs')
  const { default: workerSrc } = await import('pdfjs-dist/legacy/build/pdf.worker.min.mjs?url')
  pdfjs.GlobalWorkerOptions.workerSrc = workerSrc
  const spare = bytes.slice() // pdf.js 가 원본을 워커로 넘겨 비우므로, 진단용 사본을 둔다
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
  let pieces = 0 // 글자 조각 수 (내용이 비었어도 센다)
  for (let p = 1; p <= readPages; p++) {
    const page = await doc.getPage(p)
    const content = await page.getTextContent()
    let line = ''
    const lines: string[] = []
    for (const item of content.items) {
      if (!('str' in item)) continue
      pieces++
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
  const v = verdict(chars, pieces, readPages)
  if (!v.scanned && !v.unreadable) return { text, pages: total, readPages, ...v, outlined: false }
  const p = await probe(pdfjs, spare)
  const outlined = v.scanned && isOutlined(p.shapes, p.images)
  const diag = `${readPages}쪽 · 글자 ${chars} · 조각 ${pieces} · 모양 ${p.shapes} · 그림 ${p.images} · ${p.note}`
  return { text, pages: total, readPages, scanned: v.scanned && !outlined, unreadable: v.unreadable, outlined, producer: p.producer, diag }
}

// 글자가 적을 때 까닭 나누기: 조각도 거의 없으면 스캔본, 조각은 많은데 글자가 비었으면 글꼴을 못 푼 것
export function verdict(chars: number, pieces: number, pages: number) {
  const sparse = chars < pages * 15
  const unreadable = sparse && pieces >= pages * 5
  return { scanned: sparse && !unreadable, unreadable }
}

// 글자 없이 "모양"만 많고 그림은 거의 없으면, 글자를 선으로 바꿔 그린 PDF (스캔본은 쪽마다 큰 그림 1장)
export function isOutlined(shapes: number, images: number) {
  return shapes >= 100 && shapes > images * 20
}

// 글자가 적게 나왔을 때 한 번 더 (앞 2쪽): 오류를 숨기지 않는 설정(stopAtErrors)으로 읽어 숨은 오류를 얻고,
// 쪽을 그리는 명령을 세어 "모양(선)"으로 그린 글자인지 "그림(스캔)"인지 가린다. 만든 프로그램 이름도 읽는다.
async function probe(pdfjs: typeof import('pdfjs-dist/legacy/build/pdf.mjs'), data: Uint8Array) {
  const task = pdfjs.getDocument({ data, disableFontFace: true, useSystemFonts: false, cMapUrl: '/pdfjs/cmaps/', cMapPacked: true, stopAtErrors: true })
  const { OPS } = pdfjs
  const imageOps = new Set<number>([OPS.paintImageXObject, OPS.paintInlineImageXObject, OPS.paintImageMaskXObject, OPS.paintImageXObjectRepeat])
  let shapes = 0
  let images = 0
  let producer: string | undefined
  try {
    const doc = await task.promise
    const info = (await doc.getMetadata().catch(() => null))?.info as { Producer?: string } | undefined
    producer = typeof info?.Producer === 'string' ? info.Producer.slice(0, 60) : undefined
    for (let p = 1; p <= Math.min(2, doc.numPages); p++) {
      const page = await doc.getPage(p)
      await page.getTextContent()
      for (const fn of (await page.getOperatorList()).fnArray) {
        if (fn === OPS.constructPath) shapes++
        else if (imageOps.has(fn)) images++
      }
    }
    return { note: '오류 없음', shapes, images, producer }
  } catch (e) {
    return { note: `오류: ${String((e as Error)?.message ?? e).slice(0, 120)}`, shapes, images, producer }
  } finally {
    await task.destroy()
  }
}
