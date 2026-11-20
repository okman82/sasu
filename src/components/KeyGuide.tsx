import { createPortal } from 'react-dom'
import { useEffect } from 'react'
import { Copy, ExternalLink, Plus, RefreshCw, Settings, TriangleAlert, X } from 'lucide-react'

export const CODYSSEY_URL = 'https://usr.codyssey.kr'

// "코디세이 API 키 발급 · 확인 방법" 안내 창. 첫 화면과 설정의 버튼으로 연다.
// 화면 모양은 코디세이 콘솔을 흉내 낸 작은 그림(CSS)으로 보여 준다 — 실제 캡처는 쓰지 않는다(키가 비칠 수 있음).
export default function KeyGuide({ onClose }: { onClose: () => void }) {
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && onClose()
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [onClose])

  // 창은 화면 맨 위(body)에 그린다: 첫 화면 · 사이드바처럼 폭이 좁은 곳 안에서도 가운데에 뜨게
  return createPortal(
    <div className="modal-backdrop" onClick={(e) => e.target === e.currentTarget && onClose()}>
      <div className="modal key-guide" role="dialog" aria-modal="true" aria-labelledby="key-guide-title">
        <div className="modal-head">
          <h2 id="key-guide-title">코디세이 API 키 발급 · 확인 방법</h2>
          <button className="icon-button" onClick={onClose} aria-label="닫기">
            <X size={18} aria-hidden />
          </button>
        </div>
        <div className="modal-body">
          <ol className="guide-steps">
            <li>
              <div className="guide-text">
                <b>코디세이에 로그인</b>하고 오른쪽 위 <b>MY ⚙</b> → <b>API 키 관리</b>를 눌러요.
              </div>
              <div className="mock mock-menu" aria-hidden>
                <span className="mock-my">
                  MY <Settings size={12} />
                </span>
                <span className="mock-item">알림</span>
                <span className="mock-item">내정보</span>
                <span className="mock-item">코드저장소</span>
                <span className="mock-item mock-hit">API 키 관리</span>
              </div>
            </li>

            <li>
              <div className="guide-text">
                <b>내 API 키</b> 화면에서 <b>+ 키 발급</b>을 눌러요.
                <p className="guide-warn">
                  <TriangleAlert size={14} aria-hidden /> 키는 호환 방식마다 <b>1개씩</b>만(OpenAI 1개 + Anthropic 1개) 만들 수 있어요. 이미 OpenAI 키가 있는데 원문을
                  잃어버렸다면, 그 키를 <b>폐기</b>한 뒤 새로 발급해요 (원문은 다시 볼 수 없어요).
                </p>
              </div>
              <div className="mock mock-bar" aria-hidden>
                <span>
                  <b>내 API 키</b>
                  <small>활성 키 1개</small>
                </span>
                <span className="mock-btns">
                  <span className="mock-icon">
                    <RefreshCw size={12} />
                  </span>
                  <span className="mock-primary mock-hit">
                    <Plus size={12} /> 키 발급
                  </span>
                </span>
              </div>
            </li>

            <li>
              <div className="guide-text">
                <b>라벨</b>에 알아보기 쉬운 이름(예: <code>사수</code>)을 쓰고, <b>API 호환 방식</b>은 꼭 <b className="guide-key">OpenAI</b>를 골라요. 그다음 <b>키 발급</b>.
                <p className="guide-warn">
                  <TriangleAlert size={14} aria-hidden /> 처음엔 <b>Anthropic</b>이 선택돼 있어요. 사수는 OpenAI 방식으로 질문을 보내서, Anthropic 키로는 대화가 안 될 수 있어요.
                </p>
              </div>
              <div className="mock mock-form" aria-hidden>
                <small>라벨</small>
                <span className="mock-input">사수</span>
                <small>API 호환 방식</small>
                <span className="mock-seg">
                  <span>Anthropic</span>
                  <span className="mock-on mock-hit">OpenAI</span>
                </span>
              </div>
            </li>

            <li>
              <div className="guide-text">
                <b>발급된 API 키</b> 창에서 <b>복사 버튼</b>을 눌러 복사하고, 사수 첫 화면의 키 칸에 붙여 넣은 뒤 <b>시작하기</b>.
                <p className="guide-warn">
                  <TriangleAlert size={14} aria-hidden /> 키는 <b>한 번만</b> 보여요. 창을 닫기 전에 복사하세요. 놓쳤다면 새로 발급하면 돼요.
                </p>
              </div>
              <div className="mock mock-key" aria-hidden>
                <span className="mock-input">sk-cody-live-••••••••</span>
                <span className="mock-icon mock-hit">
                  <Copy size={12} />
                </span>
                <small>이 값은 한 번만 표시됩니다.</small>
              </div>
            </li>
          </ol>

          <div className="guide-note">
            <b>등록된 키 확인 · 폐기</b> — 코디세이 <b>API 키 관리</b> 화면의 <b>활성 키 N개</b>에서 볼 수 있어요. 새어 나간 것 같으면 거기서 폐기하고 새로 발급한 뒤, 사수 <b>설정 → 다른 키로 바꾸기</b>로 바꿔요.
          </div>
          <p className="hint guide-foot">
            사수에서 "이 키로는 쓸 수 없어요(권한 없음)"가 뜨면 3번의 호환 방식을 <b>OpenAI</b>로 골라 새로 발급해 보세요. 키는 이 브라우저에만 암호화해서 저장돼요.
          </p>
          <div className="row">
            <a className="button small" href={CODYSSEY_URL} target="_blank" rel="noopener noreferrer">
              <ExternalLink size={14} aria-hidden /> 코디세이 열기
            </a>
            <button className="small secondary" onClick={onClose}>
              닫기
            </button>
          </div>
        </div>
      </div>
    </div>,
    document.body,
  )
}
