import { useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import { Bookmark, Star, X } from 'lucide-react'
import ConvCards from '../components/ConvCards'
import Skeleton from '../components/ui/Skeleton'
import { listAllMessages, saveMessage } from '../lib/db'
import { ago } from '../lib/time'
import type { MessageRecord } from '../lib/types'
import { useWorkspace } from '../lib/workspace'

// 마크다운 기호를 걷어 낸 미리 보기
const plain = (md: string) =>
  md
    .replace(/```[\s\S]*?```/g, ' [코드] ')
    .replace(/[#>*_`|-]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, 180)

// 즐겨찾기: 별표를 단 대화 + 저장한 답
export default function Favorites() {
  const { convs, rooms, reload, loaded } = useWorkspace()
  const [answers, setAnswers] = useState<MessageRecord[] | null>(null)
  useEffect(() => {
    listAllMessages().then((ms) => setAnswers(ms.filter((m) => m.starred).sort((a, b) => b.createdAt - a.createdAt)))
  }, [])
  const list = convs.filter((c) => c.starred)
  const titleOf = (id: string) => convs.find((c) => c.id === id)?.title ?? '지운 대화'

  async function unsave(m: MessageRecord) {
    const next = { ...m }
    delete next.starred
    await saveMessage(next)
    setAnswers((a) => a?.filter((x) => x.id !== m.id) ?? null)
  }

  return (
    <section>
      <h1 className="page-title">
        <Star size={22} aria-hidden /> 즐겨찾기
      </h1>
      <p className="sub">다시 볼 대화에 별표(☆)를, 좋은 답에 "저장"을 눌러 두면 여기에 모여요.</p>

      <h2 className="group-title">
        <Star size={14} aria-hidden /> 별표한 대화 <span>{list.length}</span>
      </h2>
      {!loaded ? (
        <Skeleton lines={3} />
      ) : list.length === 0 ? (
        <div className="empty-card">사이드바 · 학습 기록 · 대화 위쪽의 ☆ 를 눌러 보세요.</div>
      ) : (
        <ConvCards items={list} rooms={rooms} onChanged={reload} />
      )}

      <h2 className="group-title" style={{ marginTop: 24 }}>
        <Bookmark size={14} aria-hidden /> 저장한 답 <span>{answers?.length ?? ''}</span>
      </h2>
      {!answers ? (
        <Skeleton lines={3} />
      ) : answers.length === 0 ? (
        <div className="empty-card">답 아래 "저장"을 누르면 여기에 모여요.</div>
      ) : (
        <ul className="conv-cards">
          {answers.map((m) => (
            <li key={m.id} className="conv-card">
              <Link to={`/c/${m.conversationId}`}>
                <b>{titleOf(m.conversationId)}</b>
                <span className="saved-preview">{plain(m.content)}</span>
                <span className="conv-card-meta">
                  <span>{ago(m.createdAt)}</span>
                </span>
              </Link>
              <button className="icon-button conv-card-star" onClick={() => unsave(m)} aria-label="저장 빼기" title="저장 빼기">
                <X size={16} aria-hidden />
              </button>
            </li>
          ))}
        </ul>
      )}
    </section>
  )
}
