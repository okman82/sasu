import { ArrowRight, CheckCircle2, Globe, Laptop, Server, TriangleAlert, UserCheck } from 'lucide-react'
import { currentMe } from '../lib/account'

// "내 API 키는 어떻게 지켜지나요?" — 키가 지나가는 길, 지켜 주는 것, 남는 위험, 내가 할 일을 한눈에.
// 첫 화면(접어서)과 설정(펼쳐서)에서 같이 쓴다.
export default function KeySafety() {
  return (
    <div className="key-safety">
      {currentMe().enabled && (
        <p className="hint key-safety-mode">
          아래는 <b>키만 넣고 쓰기</b>의 경우예요. 디스코드로 로그인하면 키를 사수 서버에 사람마다 다른 열쇠로 암호화해 저장하고, 질문할 때 키가 브라우저를 거치지 않아요 (개인정보 수집 · 이용 안내 참고).
        </p>
      )}
      <div className="key-flow" aria-label="키가 지나가는 길">
        <div className="flow-step">
          <Laptop size={20} aria-hidden />
          <b>내 브라우저</b>
          <span>암호화해서 보관</span>
        </div>
        <ArrowRight className="flow-arrow" size={18} aria-hidden />
        <div className="flow-step pass">
          <Server size={20} aria-hidden />
          <b>사수 서버</b>
          <span>통과만 · 저장 안 함</span>
        </div>
        <ArrowRight className="flow-arrow" size={18} aria-hidden />
        <div className="flow-step">
          <Globe size={20} aria-hidden />
          <b>Codyssey</b>
          <span>키를 확인하고 답함</span>
        </div>
      </div>
      <p className="hint flow-why">
        사수 서버를 거치는 까닭: Codyssey가 브라우저에서 바로 부르는 것을 막아 두었어요. 서버는 키를 받아 바로 넘기고 잊어요.
      </p>

      <section className="safety-block good">
        <h3>
          <CheckCircle2 size={17} aria-hidden /> 지켜 주는 것
        </h3>
        <ul>
          <li>
            <b>키 원문은 어디에도 저장하지 않아요.</b> 이 기기에서만 풀 수 있는 열쇠로 잠가 둬요. 그 열쇠는 꺼내서 다른 곳으로 가져갈 수 없어요.
          </li>
          <li>
            <b>서버 기록 · 백업 파일에 키가 남지 않아요.</b> 서버 기록에는 "언제 · 무슨 요청 · 성공했는지 · 토큰 몇 개"만 남아요.
          </li>
          <li>
            <b>다른 사이트는 이 키를 못 읽어요.</b> 브라우저가 사이트마다 저장 공간을 따로 나눠요.
          </li>
          <li>
            <b>외부 코드는 사수 화면에서 실행되지 못해요.</b> 광고 · 분석 도구 같은 다른 회사 스크립트를 보안 설정(CSP)으로 막아 뒀어요.
          </li>
        </ul>
      </section>

      <section className="safety-block warn">
        <h3>
          <TriangleAlert size={17} aria-hidden /> 그래도 남는 위험
        </h3>
        <ul>
          <li>
            <b>사수 화면 안에서 도는 코드는 키를 쓸 수 있어요.</b> 지금은 사수가 직접 만든 코드만 돌게 막아 두었지만, 브라우저에 <u>나쁜 확장 프로그램</u>이 깔려 있으면 화면 속 키를 훔칠 수 있어요.
          </li>
          <li>
            <b>이 컴퓨터를 같이 쓰는 사람도 내 키로 질문할 수 있어요.</b> "이 기기에 기억하기"를 켜 두면 사수를 여는 누구나 내 키를 쓰게 돼요 (키 글자는 보이지 않아요).
          </li>
          <li>
            <b>서버를 지나가는 건 막을 수 없어요.</b> 사수 서버는 키를 저장하지 않게 만들었지만, 서버를 운영하는 사람을 믿어야 하는 구조예요.
          </li>
        </ul>
      </section>

      <section className="safety-block todo">
        <h3>
          <UserCheck size={17} aria-hidden /> 내가 할 일
        </h3>
        <ol>
          <li>
            <b>공용 PC · 남의 컴퓨터</b>에서는 "기억하기"를 끄고, 다 쓰면 <b>설정 → 이 기기에서 키 지우기</b>.
          </li>
          <li>
            <b>모르는 브라우저 확장 프로그램</b>은 지우거나 사수 사이트에서 꺼 두기.
          </li>
          <li>
            내가 안 쓴 사용량이 보이는 등 <b>새어 나간 것 같으면</b>: 코디세이 콘솔에서 키 <b>폐기</b> → 새 키 만들기 → 사수 <b>설정 → 다른 키로 바꾸기</b>.
          </li>
        </ol>
      </section>
    </div>
  )
}
