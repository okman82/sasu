import { MessageCircle, User } from 'lucide-react'

// 제작자 및 문의 — 설정 화면 아래(펼친 카드)와 첫 화면 바닥(한 줄)에 보여 준다.
export const MAKER = 'GN루키마리너_옥경만'
export const MAKER_ID = 'okman82'

export default function Credits({ compact = false }: { compact?: boolean }) {
  if (compact) {
    return (
      <p className="credits-line">
        만든 사람 {MAKER}({MAKER_ID}) · 문의는 디스코드로
      </p>
    )
  }
  return (
    <article className="panel credits">
      <h2>제작자 및 문의</h2>
      <dl>
        <div>
          <dt>
            <User size={15} aria-hidden /> 만든 사람
          </dt>
          <dd>
            <b>{MAKER}</b> <span className="muted">({MAKER_ID})</span>
          </dd>
        </div>
        <div>
          <dt>
            <MessageCircle size={15} aria-hidden /> 문의
          </dt>
          <dd>궁금한 점 · 오류 · 바라는 기능은 <b>디스코드</b>로 문의해 주세요.</dd>
        </div>
      </dl>
    </article>
  )
}
