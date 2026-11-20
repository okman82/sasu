import { useEffect, useMemo, useState } from 'react'
import { Link } from 'react-router-dom'
import { ArrowRight, BookMarked, Clock3, Flame, History, Lightbulb, MessageSquare, NotebookPen, Repeat2, Sparkles } from 'lucide-react'
import { listAllMessages } from '../lib/db'
import { MODES, modeInfo, starters } from '../lib/modes'
import { formatMinutes, frequentPrompts, greeting, studyStats, suggestedTopics, type StatMessage } from '../lib/stats'
import { ago } from '../lib/time'
import type { ModeId, Note, Room, Settings } from '../lib/types'
import { useWorkspace } from '../lib/workspace'
import { currentMe } from '../lib/account'
import TokenPolicy from './TokenPolicy'
import Skeleton from './ui/Skeleton'

const WEEKDAY = ['일', '월', '화', '수', '목', '금', '토']

// 새 대화의 빈 화면 = 학습 대시보드 (Bento). 아래 입력창이 "시작 입력"이고, 카드를 누르면 입력창에 채워진다.
export default function Dashboard({
  mode,
  room,
  settings,
  notes,
  onPick,
  onMode,
}: {
  mode: ModeId
  room?: Room
  settings: Settings
  notes: Note[]
  onPick: (text: string) => void
  onMode: (m: ModeId) => void
}) {
  const { convs, rooms, loaded } = useWorkspace()
  const [messages, setMessages] = useState<StatMessage[] | null>(null)
  useEffect(() => {
    let alive = true
    listAllMessages().then((m) => alive && setMessages(m))
    return () => {
      alive = false
    }
  }, [convs.length])

  const stats = useMemo(() => (messages ? studyStats(messages, convs) : null), [messages, convs])
  const prompts = useMemo(() => (messages ? frequentPrompts(messages) : []), [messages])
  const topics = room ? starters(mode, room.unit) : suggestedTopics().map((t) => starters(mode, t)[0])
  const recent = (room ? convs.filter((c) => c.roomId === room.id) : convs).slice(0, 4)
  const recentNotes = (room ? notes.filter((n) => !n.roomId || n.roomId === room.id) : notes).slice(0, 3)
  const name = currentMe().user?.name
  const maxDay = Math.max(1, ...(stats?.week.map((w) => w.count) ?? [1]))
  const roomName = (id?: string) => {
    const r = id && rooms.find((x) => x.id === id)
    return r ? r.unit : '빠른 질문'
  }

  return (
    <div className="bento" aria-label="학습 대시보드">
      <section className="bento-card bento-hero">
        <p className="bento-eyebrow">
          <Sparkles size={14} aria-hidden /> {room ? `${room.subject} › ${room.unit}` : '나만의 AI 학습 튜터'}
        </p>
        <h1 className="bento-title">
          {greeting()}
          {name ? `, ${name}님` : ''}
        </h1>
        <p className="bento-lead">{room?.goal || settings.goal || '오늘은 무엇을 배워 볼까요? 아래 입력창에 물어보거나 학습 방식을 골라 시작하세요.'}</p>
        <div className="mode-chips" role="radiogroup" aria-label="학습 방식">
          {MODES.map((m) => (
            <button key={m.id} type="button" role="radio" aria-checked={m.id === mode} className={m.id === mode ? 'mode-chip on' : 'mode-chip'} onClick={() => onMode(m.id)} title={m.short}>
              {m.label}
            </button>
          ))}
        </div>
        <p className="bento-mode-note">{modeInfo(mode).short}</p>
      </section>

      <section className="bento-card bento-stats" aria-label="학습 통계">
        {!stats ? (
          <Skeleton lines={4} />
        ) : (
          <>
            <div className="stat-row">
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
                <Clock3 size={16} aria-hidden />
                <b>{formatMinutes(stats.weekMinutes)}</b>
                <span>이번 주 공부</span>
              </div>
            </div>
            <div className="week-bars" role="img" aria-label={`최근 7일 질문 수: ${stats.week.map((w) => `${WEEKDAY[new Date(w.day).getDay()]} ${w.count}`).join(', ')}`}>
              {stats.week.map((w) => (
                <div key={w.day} className="week-bar">
                  <span className="week-bar-fill" style={{ height: `${Math.max(w.count ? 12 : 4, (w.count / maxDay) * 100)}%` }} data-empty={w.count === 0 || undefined} />
                  <span className="week-bar-label">{WEEKDAY[new Date(w.day).getDay()]}</span>
                </div>
              ))}
            </div>
            <p className="stat-foot">
              최근 7일 {stats.activeDays}일 · 질문 {stats.weekQuestions}개 · 대화 {stats.conversations}건{stats.topMode ? ` · 주로 ${modeInfo(stats.topMode).label}` : ''}
            </p>
          </>
        )}
      </section>

      <section className="bento-card bento-topics">
        <h2 className="bento-h">
          <Lightbulb size={16} aria-hidden /> {room ? '이 단원 첫 질문' : '추천 주제'}
        </h2>
        <ul className="pick-list">
          {topics.slice(0, 4).map((t) => (
            <li key={t}>
              <button type="button" className="pick" onClick={() => onPick(t)}>
                <span>{t.split('\n')[0]}</span>
                <ArrowRight size={14} aria-hidden />
              </button>
            </li>
          ))}
        </ul>
      </section>

      <section className="bento-card bento-recent">
        <h2 className="bento-h">
          <History size={16} aria-hidden /> 최근 학습
          <Link to="/history" className="bento-more">
            전체
          </Link>
        </h2>
        {!loaded ? (
          <Skeleton lines={3} />
        ) : recent.length === 0 ? (
          <p className="bento-empty">첫 질문을 하면 여기에 쌓여요.</p>
        ) : (
          <ul className="recent-list">
            {recent.map((c) => (
              <li key={c.id}>
                <Link to={`/c/${c.id}`}>
                  <b>{c.title}</b>
                  <span>
                    {roomName(c.roomId)} · {ago(c.updatedAt)}
                  </span>
                </Link>
              </li>
            ))}
          </ul>
        )}
      </section>

      <section className="bento-card bento-prompts">
        <h2 className="bento-h">
          <Repeat2 size={16} aria-hidden /> {prompts.some((p) => p.count > 1) ? '자주 쓰는 질문' : '최근 질문 다시 쓰기'}
        </h2>
        {!messages ? (
          <Skeleton lines={3} />
        ) : prompts.length === 0 ? (
          <p className="bento-empty">질문을 하면 다시 쓰기 쉽게 모아 둬요.</p>
        ) : (
          <ul className="pick-list">
            {prompts.map((p) => (
              <li key={p.text}>
                <button type="button" className="pick" onClick={() => onPick(p.text)}>
                  <span>{p.text}</span>
                  {p.count > 1 && <span className="pick-count">{p.count}회</span>}
                </button>
              </li>
            ))}
          </ul>
        )}
      </section>

      <section className="bento-card bento-notes">
        <h2 className="bento-h">
          <NotebookPen size={16} aria-hidden /> 최근 학습 노트
          <Link to="/materials" className="bento-more">
            전체
          </Link>
        </h2>
        {recentNotes.length === 0 ? (
          <p className="bento-empty">
            <BookMarked size={14} aria-hidden /> 답 아래 "노트에 추가"로 오개념 · 배운 것을 모아 두면 사수가 참고해요.
          </p>
        ) : (
          <ul className="note-mini">
            {recentNotes.map((n) => (
              <li key={n.id}>{n.text}</li>
            ))}
          </ul>
        )}
      </section>

      <TokenPolicy className="token-policy-main bento-policy" />
    </div>
  )
}
