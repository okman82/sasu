import { Link } from 'react-router-dom'
import { MessageSquare, Star } from 'lucide-react'
import { starConversation } from '../lib/db'
import { modeInfo } from '../lib/modes'
import { ago } from '../lib/time'
import type { Room } from '../lib/types'
import type { ConvItem } from '../lib/workspace'

// 날짜로 묶기: 오늘 · 어제 · 이번 주 · 이번 달 · 그 전
export function groupByDay(items: ConvItem[], now = Date.now()) {
  const day = new Date(now)
  day.setHours(0, 0, 0, 0)
  const today = day.getTime()
  const edges: [string, number][] = [
    ['오늘', today],
    ['어제', today - 86_400_000],
    ['이번 주', today - 6 * 86_400_000],
    ['이번 달', today - 29 * 86_400_000],
    ['그 전', -Infinity],
  ]
  const groups = new Map<string, ConvItem[]>()
  for (const c of items) {
    const label = edges.find(([, from]) => c.updatedAt >= from)![0]
    groups.set(label, [...(groups.get(label) ?? []), c])
  }
  return [...groups.entries()]
}

// 학습 기록 · 즐겨찾기에서 쓰는 대화 카드 목록
export default function ConvCards({ items, rooms, onChanged }: { items: ConvItem[]; rooms: Room[]; onChanged: () => void }) {
  const roomName = (id?: string) => {
    const r = id && rooms.find((x) => x.id === id)
    return r ? `${r.subject} › ${r.unit}` : '빠른 질문'
  }
  return (
    <ul className="conv-cards">
      {items.map((c) => (
        <li key={c.id} className="conv-card">
          <Link to={`/c/${c.id}`}>
            <b>{c.title}</b>
            <span className="conv-card-meta">
              <span className="pill">{modeInfo(c.mode).label}</span>
              <span>{roomName(c.roomId)}</span>
              <span>
                <MessageSquare size={12} aria-hidden /> {c.count}
              </span>
              <span>{ago(c.updatedAt)}</span>
            </span>
          </Link>
          <button
            className="icon-button conv-card-star"
            aria-pressed={!!c.starred}
            aria-label={`${c.title} ${c.starred ? '즐겨찾기 빼기' : '즐겨찾기'}`}
            title={c.starred ? '즐겨찾기 빼기' : '즐겨찾기'}
            onClick={async () => {
              await starConversation(c.id, !c.starred)
              onChanged()
            }}
          >
            <Star size={16} aria-hidden className={c.starred ? 'filled' : undefined} />
          </button>
        </li>
      ))}
    </ul>
  )
}
