import { useState } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { FileDown, FolderOpen, Library, MessageSquarePlus, Plus, Settings2 } from 'lucide-react'
import Tabs from '../components/ui/Tabs'
import ExportDialog from '../components/ExportDialog'
import Notes from './Notes'
import AttachmentLibrary from '../components/AttachmentLibrary'
import { ago } from '../lib/time'
import { modeInfo } from '../lib/modes'
import type { Room } from '../lib/types'
import { useWorkspace } from '../lib/workspace'

// 학습 자료: 학습 방(과목 · 단원별 묶음, README.md 정리본)과 학습 노트를 한곳에서
export default function Materials() {
  const { rooms, convs, setRoomId, reload } = useWorkspace()
  const navigate = useNavigate()
  const [exporting, setExporting] = useState<Room | null>(null)

  const roomsTab = (
    <div className="room-grid">
      {rooms.map((r) => {
        const count = convs.filter((c) => c.roomId === r.id).length
        return (
          <article key={r.id} className="room-card">
            <div className="room-card-head">
              <FolderOpen size={18} aria-hidden />
              <div>
                <b>{r.unit}</b>
                <span>{r.subject}</span>
              </div>
            </div>
            {r.goal && <p className="room-card-goal">{r.goal}</p>}
            <p className="room-card-meta">
              대화 {count}건 · 기본 모드 {modeInfo(r.defaultMode).label} · {ago(r.updatedAt)}
              {r.summary && ' · 정리본 있음'}
            </p>
            <div className="room-card-actions">
              <button
                className="small"
                onClick={() => {
                  setRoomId(r.id)
                  navigate('/')
                }}
              >
                <MessageSquarePlus size={15} aria-hidden /> 이 방에서 대화
              </button>
              <button className="small secondary" onClick={() => setExporting(r)} disabled={count === 0} title={count ? '' : '대화가 생기면 내려받을 수 있어요'}>
                <FileDown size={15} aria-hidden /> README.md
              </button>
              <Link className="button small secondary" to={`/room/${r.id}/edit`}>
                <Settings2 size={15} aria-hidden /> 방 설정
              </Link>
            </div>
          </article>
        )
      })}
      <Link to="/room/new" className="room-card room-card-new">
        <Plus size={20} aria-hidden /> 새 학습 방 만들기
        <span>과목 · 단원 · 목표를 정하면 사수가 그 범위에 맞춰 가르쳐요</span>
      </Link>
    </div>
  )

  return (
    <section>
      <h1 className="page-title">
        <Library size={22} aria-hidden /> 학습 자료
      </h1>
      <p className="sub">과목 · 단원별 학습 방, 사수가 참고하는 학습 노트, 질문에 붙였던 파일을 모아 봐요.</p>
      <Tabs
        label="학습 자료"
        items={[
          { id: 'rooms', label: `학습 방 ${rooms.length}`, content: roomsTab },
          { id: 'notes', label: '학습 노트', content: <Notes embedded /> },
          { id: 'files', label: '첨부한 파일', content: <AttachmentLibrary convs={convs} /> },
        ]}
      />
      {exporting && <ExportDialog room={exporting} onClose={() => setExporting(null)} onSaved={reload} />}
    </section>
  )
}
