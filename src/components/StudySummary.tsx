import { useEffect, useMemo, useState } from 'react'
import { CalendarDays, Clock3, Flame, MessageSquare } from 'lucide-react'
import { listAllMessages } from '../lib/db'
import { MODES } from '../lib/modes'
import { dayStart, formatMinutes, studyStats, type StatMessage } from '../lib/stats'
import type { ConvItem } from '../lib/workspace'
import Skeleton from './ui/Skeleton'

const DAY = 86_400_000
const WEEKS = 12

// 학습 기록 위쪽 요약: 숫자 4개 + 12주 잔디 + 모드별 비율 (이 기기 기록만)
export default function StudySummary({ convs }: { convs: ConvItem[] }) {
  const [messages, setMessages] = useState<StatMessage[] | null>(null)
  useEffect(() => {
    listAllMessages().then(setMessages)
  }, [convs.length])

  const stats = useMemo(() => (messages ? studyStats(messages, convs) : null), [messages, convs])

  // 12주 x 7일 칸 (오늘이 마지막 칸)
  const grid = useMemo(() => {
    if (!messages) return []
    const counts = new Map<number, number>()
    for (const m of messages) if (m.role === 'user' && !m.request) counts.set(dayStart(m.createdAt), (counts.get(dayStart(m.createdAt)) ?? 0) + 1)
    const today = dayStart(Date.now())
    const end = today + (6 - new Date(today).getDay()) * DAY // 이번 주 토요일
    const start = end - (WEEKS * 7 - 1) * DAY
    return Array.from({ length: WEEKS * 7 }, (_, i) => {
      const day = dayStart(start + i * DAY + DAY / 2)
      return { day, count: counts.get(day) ?? 0, future: day > today }
    })
  }, [messages])

  const modes = useMemo(() => {
    const total = convs.length || 1
    return MODES.map((m) => ({ ...m, n: convs.filter((c) => c.mode === m.id).length }))
      .filter((m) => m.n > 0)
      .sort((a, b) => b.n - a.n)
      .map((m) => ({ ...m, pct: Math.round((m.n / total) * 100) }))
  }, [convs])

  if (!stats) return <Skeleton lines={3} height={18} />
  const level = (n: number) => (n === 0 ? 0 : n < 2 ? 1 : n < 4 ? 2 : n < 7 ? 3 : 4)

  return (
    <div className="summary">
      <div className="summary-stats">
        <div className="stat">
          <Flame size={16} aria-hidden />
          <b>{stats.streak}일</b>
          <span>연속 학습</span>
        </div>
        <div className="stat">
          <MessageSquare size={16} aria-hidden />
          <b>{stats.questions.toLocaleString()}</b>
          <span>전체 질문</span>
        </div>
        <div className="stat">
          <CalendarDays size={16} aria-hidden />
          <b>{stats.activeDays}/7일</b>
          <span>최근 7일 공부</span>
        </div>
        <div className="stat">
          <Clock3 size={16} aria-hidden />
          <b>{formatMinutes(stats.minutes)}</b>
          <span>어림 공부 시간</span>
        </div>
      </div>

      <div className="summary-row">
        <div className="heat-wrap">
          <p className="summary-label">최근 12주 질문</p>
          <div className="heat" role="img" aria-label={`최근 12주 동안 공부한 날 ${grid.filter((g) => g.count).length}일`}>
            {grid.map((g) => (
              <span key={g.day} className={`heat-cell l${g.future ? 'x' : level(g.count)}`} title={g.future ? '' : `${new Date(g.day).toLocaleDateString('ko-KR', { month: 'short', day: 'numeric' })} · 질문 ${g.count}개`} />
            ))}
          </div>
          <p className="heat-legend" aria-hidden>
            적음 <span className="heat-cell l0" /> <span className="heat-cell l1" /> <span className="heat-cell l2" /> <span className="heat-cell l3" /> <span className="heat-cell l4" /> 많음
          </p>
        </div>
        {modes.length > 0 && (
          <div className="mode-share">
            <p className="summary-label">학습 방식</p>
            <ul>
              {modes.map((m) => (
                <li key={m.id}>
                  <span className="mode-share-name">{m.label}</span>
                  <span className="mode-share-bar">
                    <span style={{ width: `${Math.max(4, m.pct)}%` }} />
                  </span>
                  <span className="mode-share-n">{m.n}</span>
                </li>
              ))}
            </ul>
          </div>
        )}
      </div>
      <p className="summary-note">공부 시간은 질문 시각으로 어림한 값이에요 (30분 넘게 쉬면 끊어서 셈). 이 기기의 기록만 세요.</p>
    </div>
  )
}
