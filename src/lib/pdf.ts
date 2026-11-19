// PDF 에서 글자를 뽑는다 (첨부파일 2단계). pdf.js 는 PDF 를 붙일 때만 불러온다 (앱 처음 열 때는 안 받음).
// 워커 파일도 앱과 같은 주소에서 받으므로 CSP(script-src 'self')를 바꾸지 않는다.
const MAX_PAGES = 300

export interface PdfText {
  text: string
  pages: number
  readPages: number
  scanned: boolean // 글자 조각 자체가 거의 없음 (스캔한 그림 PDF)
  unreadable: boolean // 글자 조각은 있는데 내용이 비어 있음 (이 브라우저가 글꼴을 풀지 못함)
  diag?: string // 글자가 적을 때만: 숫자와 pdf.js 가 숨긴 오류 (원인 찾기용)
}

export async function pdfToText(bytes: Uint8Array): Promise<PdfText> {
  // legacy 판을 쓴다: 기본 판은 아주 최신 기능(Math.sumPrecise · Map.getOrInsertComputed)을 그냥 써서
  // 휴대폰 브라우저(삼성 인터넷 · 업데이트 안 된 크롬 등)에서는 글꼴 변환이 조용히 실패하고 글자가 빈칸이 된다
  // (크롬으로 인쇄한 PDF 처럼 TrueType 글꼴이 든 파일이 "글자 없는 PDF"로 잘못 보였음). legacy 판은 대체 코드를 품고 있다.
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
  const diag = v.scanned || v.unreadable ? `${readPages}쪽 · 글자 ${chars} · 조각 ${pieces} · ${await probe(pdfjs, spare)}` : undefined
  return { text, pages: total, readPages, ...v, diag }
}

// 글자가 적을 때 까닭 나누기: 조각도 거의 없으면 스캔본, 조각은 많은데 글자가 비었으면 글꼴을 못 푼 것
export function verdict(chars: number, pieces: number, pages: number) {
  const sparse = chars < pages * 15
  const unreadable = sparse && pieces >= pages * 5
  return { scanned: sparse && !unreadable, unreadable }
}

// 글자가 적게 나왔을 때 한 번 더: 오류를 숨기지 않는 설정(stopAtErrors)으로 앞 2쪽을 읽어 진짜 까닭을 얻는다
async function probe(pdfjs: typeof import('pdfjs-dist/legacy/build/pdf.mjs'), data: Uint8Array) {
  const task = pdfjs.getDocument({ data, disableFontFace: true, useSystemFonts: false, cMapUrl: '/pdfjs/cmaps/', cMapPacked: true, stopAtErrors: true })
  try {
    const doc = await task.promise
    for (let p = 1; p <= Math.min(2, doc.numPages); p++) await (await doc.getPage(p)).getTextContent()
    return '오류 없음'
  } catch (e) {
    return `오류: ${String((e as Error)?.message ?? e).slice(0, 120)}`
  } finally {
    await task.destroy()
  }
}
