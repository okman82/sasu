import { Printer } from 'lucide-react'
import type { ResaveHelp } from '../lib/attachments'

// 읽지 못한 PDF 아래에 보여 주는 "PDF로 저장" 다시 저장 방법
export default function PdfResaveGuide({ help }: { help: ResaveHelp }) {
  return (
    <div className="pdf-guide">
      {help.msPrint && (
        <p className="pdf-guide-cause">
          이 파일은 <b>Microsoft Print to PDF</b>로 만들어졌어요. 이 방식은 글자를 모양으로 바꿔 저장해서 글자를 읽을 수 없어요.
        </p>
      )}
      <p className="pdf-guide-title">
        <Printer size={15} aria-hidden /> 이렇게 다시 저장하면 읽을 수 있어요
      </p>
      <ol>
        <li>원본(미션 페이지 · 웹 문서)을 <b>크롬</b>에서 열기</li>
        <li>
          <kbd>Ctrl</kbd> + <kbd>P</kbd> (인쇄)
        </li>
        <li>
          대상(프린터)을 <b>“PDF로 저장”</b>으로 바꾸기 — “Microsoft Print to PDF” 말고
        </li>
        <li>저장한 파일을 📎로 다시 붙이기</li>
      </ol>
      <p className="pdf-guide-tip">Word · 한글 문서는 그 프로그램에서 “다른 이름으로 저장 → PDF”로 저장해도 돼요.</p>
    </div>
  )
}
