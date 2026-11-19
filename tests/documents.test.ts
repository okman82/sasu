import { describe, expect, it } from 'vitest'
import { strToU8, zipSync } from 'fflate'
import { docxToText, xlsxToText } from '../src/lib/office'
import { readAttachment } from '../src/lib/attachments'

const W = 'xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"'

function docx(body: string) {
  return zipSync({
    '[Content_Types].xml': strToU8('<Types/>'),
    'word/document.xml': strToU8(`<?xml version="1.0" encoding="UTF-8"?><w:document ${W}><w:body>${body}</w:body></w:document>`),
  })
}
const p = (text: string, style = '') =>
  `<w:p>${style ? `<w:pPr><w:pStyle w:val="${style}"/></w:pPr>` : ''}<w:r><w:t xml:space="preserve">${text}</w:t></w:r></w:p>`

function xlsx(sheets: { name: string; rows: string }[], shared: string[]) {
  const files: Record<string, Uint8Array> = {
    'xl/workbook.xml': strToU8(
      `<workbook xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"><sheets>${sheets
        .map((s, i) => `<sheet name="${s.name}" sheetId="${i + 1}" r:id="rId${i + 1}"/>`)
        .join('')}</sheets></workbook>`,
    ),
    'xl/_rels/workbook.xml.rels': strToU8(
      `<Relationships>${sheets.map((_, i) => `<Relationship Id="rId${i + 1}" Target="worksheets/sheet${i + 1}.xml"/>`).join('')}</Relationships>`,
    ),
    'xl/sharedStrings.xml': strToU8(`<sst>${shared.map((s) => `<si><t>${s}</t></si>`).join('')}</sst>`),
  }
  sheets.forEach((s, i) => (files[`xl/worksheets/sheet${i + 1}.xml`] = strToU8(`<worksheet><sheetData>${s.rows}</sheetData></worksheet>`)))
  return zipSync(files)
}

// 글자 한 줄이 든 가장 작은 PDF
function tinyPdf(text: string) {
  const stream = `BT /F1 24 Tf 72 720 Td (${text}) Tj ET`
  const objs = [
    '<< /Type /Catalog /Pages 2 0 R >>',
    '<< /Type /Pages /Kids [3 0 R] /Count 1 >>',
    '<< /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] /Resources << /Font << /F1 5 0 R >> >> /Contents 4 0 R >>',
    `<< /Length ${stream.length} >>\nstream\n${stream}\nendstream`,
    '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>',
  ]
  let out = '%PDF-1.4\n'
  const offsets: number[] = []
  objs.forEach((o, i) => {
    offsets.push(out.length)
    out += `${i + 1} 0 obj\n${o}\nendobj\n`
  })
  const xref = out.length
  out += `xref\n0 ${objs.length + 1}\n0000000000 65535 f \n${offsets.map((o) => `${String(o).padStart(10, '0')} 00000 n \n`).join('')}`
  out += `trailer\n<< /Size ${objs.length + 1} /Root 1 0 R >>\nstartxref\n${xref}\n%%EOF\n`
  return strToU8(out)
}

describe('Word (.docx)', () => {
  it('문단 · 제목 · 표를 글자로 뽑는다', () => {
    const body =
      p('서버 점검 보고서', 'Title') +
      p('1. 개요', 'Heading1') +
      p('Nginx 502 오류가 &lt;간헐적으로&gt; 발생함 &amp; 원인 분석') +
      '<w:tbl><w:tr><w:tc>' + p('항목') + '</w:tc><w:tc>' + p('값') + '</w:tc></w:tr>' +
      '<w:tr><w:tc>' + p('timeout') + '</w:tc><w:tc>' + p('60s') + '</w:tc></w:tr></w:tbl>'
    const text = docxToText(docx(body))
    expect(text).toContain('# 서버 점검 보고서')
    expect(text).toContain('# 1. 개요')
    expect(text).toContain('Nginx 502 오류가 <간헐적으로> 발생함 & 원인 분석')
    expect(text).toContain('| 항목 | 값 |\n| --- | --- |\n| timeout | 60s |')
  })

  it('Word 문서가 아니면 알기 쉽게 거절한다', () => {
    expect(() => docxToText(new Uint8Array([1, 2, 3]))).toThrow('열지 못했어요')
  })
})

describe('Excel (.xlsx)', () => {
  it('시트마다 표로 뽑는다 (공유 문자열 · 숫자 · 빈 칸)', () => {
    const rows =
      '<row r="1"><c r="A1" t="s"><v>0</v></c><c r="B1" t="s"><v>1</v></c><c r="C1" t="s"><v>2</v></c></row>' +
      '<row r="2"><c r="A2" t="s"><v>3</v></c><c r="B2"><v>512</v></c><c r="C2" t="b"><v>1</v></c></row>' +
      '<row r="3"><c r="A3" t="inlineStr"><is><t>db-02</t></is></c><c r="C3" t="b"><v>0</v></c></row>'
    const text = xlsxToText(xlsx([{ name: '서버 목록', rows }, { name: '빈 시트', rows: '' }], ['서버', '메모리(MB)', '정상', 'web-01']))
    expect(text).toContain('## 시트: 서버 목록')
    expect(text).toContain('| 서버 | 메모리(MB) | 정상 |')
    expect(text).toContain('| web-01 | 512 | TRUE |')
    expect(text).toContain('| db-02 |  | FALSE |')
    expect(text).not.toContain('빈 시트') // 비어 있는 시트는 넣지 않는다
  })
})

describe('첨부로 붙이기', () => {
  const file = (name: string, bytes: Uint8Array) => new File([bytes as BlobPart], name)

  it('docx · xlsx 를 텍스트 첨부로 만들고 쪽 · 시트 정보를 단다', async () => {
    const d = await readAttachment(file('보고서.docx', docx(p('안녕하세요'))))
    expect(d.ok && d.attachment).toMatchObject({ lang: 'markdown', detail: '글자 · 표', text: '안녕하세요' })
    const x = await readAttachment(file('목록.xlsx', xlsx([{ name: 'S', rows: '<row r="1"><c r="A1" t="s"><v>0</v></c></row>' }], ['a'])))
    expect(x.ok && x.attachment.detail).toBe('시트 1개 · 표')
  })

  // PDF 는 pdf.js 브라우저 빌드라 Node 에서는 돌지 않는다 → 브라우저에서 확인 (tinyPdf 로 만든 파일 사용)
  it('PDF 시험 파일은 올바른 구조다', () => {
    const text = new TextDecoder().decode(tinyPdf('Hello SASU 4729'))
    expect(text.startsWith('%PDF-1.4')).toBe(true)
    expect(text).toContain('(Hello SASU 4729) Tj')
  })

  it('예전 형식(.doc · .xls)과 한글 파일은 알맞은 안내로 거절한다', async () => {
    const doc = await readAttachment(file('옛날.doc', strToU8('x')))
    expect(!doc.ok && doc.reason).toContain('.docx')
    const hwp = await readAttachment(file('문서.hwp', strToU8('x')))
    expect(!hwp.ok && hwp.reason).toContain('PDF 로 저장')
  })
})

describe('PDF 글자 판정', () => {
  it('조각도 없으면 스캔본, 조각은 많은데 비었으면 글꼴을 못 푼 것, 글자가 넉넉하면 정상', async () => {
    const { verdict } = await import('../src/lib/pdf')
    expect(verdict(0, 2, 6)).toEqual({ scanned: true, unreadable: false }) // 그림만 있는 PDF
    expect(verdict(0, 900, 6)).toEqual({ scanned: false, unreadable: true }) // 글꼴 변환 실패
    expect(verdict(5858, 900, 6)).toEqual({ scanned: false, unreadable: false }) // 미션3.pdf 정상
  })
})

describe('글자를 모양으로 그린 PDF 가리기', () => {
  it('모양이 많고 그림이 거의 없으면 "모양 글자", 큰 그림 위주면 스캔본', async () => {
    const { isOutlined } = await import('../src/lib/pdf')
    expect(isOutlined(734, 2)).toBe(true) // Downloads/미션3.pdf (Microsoft Print to PDF) 앞 2쪽
    expect(isOutlined(3, 2)).toBe(false) // 쪽마다 스캔 그림 1장
    expect(isOutlined(40, 0)).toBe(false) // 표 선 몇 개뿐인 빈 문서
  })
})

describe('Microsoft Print to PDF 알아보기', () => {
  it('만든 프로그램 이름으로 알아본다', async () => {
    const { isMsPrint } = await import('../src/lib/attachments')
    expect(isMsPrint('Microsoft: Print To PDF')).toBe(true) // Downloads/미션3.pdf 실제 값
    expect(isMsPrint('Microsoft Print to PDF')).toBe(true)
    expect(isMsPrint('Skia/PDF m156')).toBe(false) // 크롬 "PDF로 저장"
    expect(isMsPrint(undefined)).toBe(false)
  })
})
