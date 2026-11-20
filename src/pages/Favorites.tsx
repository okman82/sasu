import { Star } from 'lucide-react'
import ConvCards from '../components/ConvCards'
import Skeleton from '../components/ui/Skeleton'
import { useWorkspace } from '../lib/workspace'

// 즐겨찾기: 별표를 단 대화 (사이드바 · 학습 기록 · 대화 위쪽의 ☆ 로 켜고 끈다)
export default function Favorites() {
  const { convs, rooms, reload, loaded } = useWorkspace()
  const list = convs.filter((c) => c.starred)
  return (
    <section>
      <h1 className="page-title">
        <Star size={22} aria-hidden /> 즐겨찾기
      </h1>
      <p className="sub">다시 볼 대화에 별표(☆)를 달아 두면 여기에 모여요. 기억할 내용은 답 아래 "노트에 추가"로 남기면 사수가 다음 질문부터 참고해요.</p>
      {!loaded ? (
        <Skeleton lines={3} />
      ) : list.length === 0 ? (
        <div className="empty-card">사이드바 · 학습 기록 · 대화 위쪽의 ☆ 를 눌러 보세요.</div>
      ) : (
        <ConvCards items={list} rooms={rooms} onChanged={reload} />
      )}
    </section>
  )
}
