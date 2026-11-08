import { useState } from 'react'
import { Download, Share } from 'lucide-react'
import { useInstall } from '../lib/install'

// 홈 화면에 사수 앱 아이콘을 만드는 안내. 이미 앱으로 열었으면 보이지 않는다.
export default function InstallPanel({ compact = false }: { compact?: boolean }) {
  const { canPrompt, installed, ios, install } = useInstall()
  const [done, setDone] = useState(false)

  if (installed || done) return null

  if (canPrompt) {
    const button = (
      <button className={compact ? 'secondary small' : 'small'} onClick={async () => setDone(await install())}>
        <Download aria-hidden size={18} /> 앱으로 설치하기
      </button>
    )
    if (compact) return button
    return (
      <article className="panel">
        <h2>앱으로 설치</h2>
        <p className="sub">홈 화면에 사수 아이콘이 생기고, 주소창 없이 앱처럼 열려요.</p>
        {button}
      </article>
    )
  }

  if (ios && !compact) {
    return (
      <article className="panel">
        <h2>앱으로 설치</h2>
        <p className="sub">
          사파리 아래쪽 <Share aria-hidden size={16} /> 공유 버튼 → <b>홈 화면에 추가</b>를 누르면 사수 아이콘이 생겨요.
        </p>
      </article>
    )
  }

  if (!compact) {
    return (
      <article className="panel">
        <h2>앱으로 설치</h2>
        <p className="sub">
          크롬 주소창 오른쪽의 설치 아이콘이나 메뉴(⋮) → <b>앱 설치</b>(또는 <b>홈 화면에 추가</b>)를 눌러 주세요.
        </p>
      </article>
    )
  }
  return null
}
