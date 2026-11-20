import { useEffect } from 'react'
import { createPortal } from 'react-dom'
import { X } from 'lucide-react'
import { PRIVACY_VERSION } from '../lib/privacy'
import { MAKER, MAKER_ID } from './Credits'

// v2(디스코드로 로그인)의 개인정보 수집 · 이용 안내. "키만 넣고 쓰기"는 서버에 아무것도 저장하지 않으므로 해당 없다.
export function PrivacyBody() {
  return (
    <div className="privacy-body">
      <p className="hint">
        디스코드로 로그인할 때만 해당돼요. <b>"키만 넣고 쓰기"</b>는 사수 서버에 아무것도 저장하지 않아요.
      </p>

      <h3>1. 모으는 정보</h3>
      <table className="privacy-table">
        <tbody>
          <tr>
            <th>디스코드 계정</th>
            <td>디스코드 사용자 ID, 표시 이름(서버 별명)</td>
          </tr>
          <tr>
            <th>로그인 기록</th>
            <td>로그인 유지 기간, 마지막 사용 시각, 브라우저 종류(기기 이름 표시용)</td>
          </tr>
          <tr>
            <th>Codyssey API 키</th>
            <td>등록한 경우 — 암호화해서 저장 (화면에는 끝 4자리만)</td>
          </tr>
          <tr>
            <th>학습 기록</th>
            <td>기록 동기화를 켠 경우만 — 대화 · 학습 노트 · 학습 방 · 설정 (암호화해서 저장)</td>
          </tr>
        </tbody>
      </table>
      <p className="hint">디스코드 역할(코디세이 참가자인지)은 로그인할 때 확인만 하고 저장하지 않아요. 디스코드 로그인 토큰도 저장하지 않아요.</p>

      <h3>2. 쓰는 목적</h3>
      <ul>
        <li>코디세이 참가자인지 확인하고 로그인을 유지해요.</li>
        <li>PC · 휴대폰 어디서든 키를 다시 넣지 않고 질문할 수 있게 해요.</li>
        <li>기록 동기화를 켜면 여러 기기의 학습 기록을 맞춰요.</li>
      </ul>

      <h3>3. 보관 기간</h3>
      <ul>
        <li>
          <b>계정을 지울 때까지</b> 보관하고, 지우면 서버의 키 · 기록 · 로그인이 모두 바로 지워져요.
        </li>
        <li>로그인은 7일이 지나면 끝나요 (다시 로그인할 때 참가자 역할을 다시 확인).</li>
      </ul>

      <h3>4. 어떻게 지키나</h3>
      <ul>
        <li>키와 학습 기록은 사람마다 다른 열쇠로 암호화(AES-256-GCM)하고, 그 열쇠는 서버 비밀 열쇠로 한 번 더 잠가 둬요.</li>
        <li>
          운영자는 내용을 열람하지 않아요. 다만 질문을 보내려면 서버가 키를 풀어야 해서, <b>서버 비밀 열쇠로 풀 수 있는 구조</b>예요.
        </li>
        <li>키 · 대화 내용은 서버 기록(로그)에 남기지 않아요.</li>
      </ul>

      <h3>5. 맡기는 곳 · 국외 이전</h3>
      <table className="privacy-table">
        <tbody>
          <tr>
            <th>Vercel (미국)</th>
            <td>사수 화면 · 서버 운영</td>
          </tr>
          <tr>
            <th>Neon (미국 동부)</th>
            <td>위 1번 정보를 암호화된 채로 저장</td>
          </tr>
          <tr>
            <th>Discord (미국)</th>
            <td>로그인 · 참가자 역할 확인</td>
          </tr>
          <tr>
            <th>Codyssey → AI 회사</th>
            <td>
              질문할 때 지시문 · 최근 대화가 Codyssey와 고른 AI 회사(OpenAI · Anthropic · Google)로 가요. <b>Codyssey는 모든 호출을 감사 로그로 남기고, 질문 · 답(프롬프트 · 응답)을 콘텐츠 이력으로 저장해 기관 운영자가 볼 수 있어요</b> (Codyssey 정책 · 로그인 여부와 상관없이 같음).
            </td>
          </tr>
        </tbody>
      </table>

      <h3>6. 내 권리</h3>
      <ul>
        <li>
          설정 → 디스코드 계정에서 언제든 <b>로그아웃 · 서버의 키 지우기 · 동기화 끄기 · 계정 지우기</b>를 할 수 있어요.
        </li>
        <li>
          동의하지 않아도 돼요. <b>"키만 넣고 쓰기"로 모든 기능</b>을 쓸 수 있어요 (기기마다 키 입력 · 기록은 그 기기에만).
        </li>
        <li>
          문의: {MAKER}({MAKER_ID}) · 디스코드
        </li>
      </ul>
      <p className="privacy-version">안내 판: {PRIVACY_VERSION}</p>
    </div>
  )
}

export default function PrivacyNotice({ onClose }: { onClose: () => void }) {
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && onClose()
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [onClose])
  return createPortal(
    <div className="modal-backdrop" onClick={(e) => e.target === e.currentTarget && onClose()}>
      <div className="modal privacy-modal" role="dialog" aria-modal="true" aria-labelledby="privacy-title">
        <div className="modal-head">
          <h2 id="privacy-title">개인정보 수집 · 이용 안내</h2>
          <button className="icon-button" onClick={onClose} aria-label="닫기">
            <X size={18} aria-hidden />
          </button>
        </div>
        <PrivacyBody />
        <button type="button" className="privacy-close" onClick={onClose}>
          확인
        </button>
      </div>
    </div>,
    document.body,
  )
}
