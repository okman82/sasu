import { useEffect } from 'react'
import { useParams } from 'react-router-dom'
import Chat from './Chat'
import { getConversation } from '../lib/db'
import { useWorkspace } from '../lib/workspace'

// 대화 화면 (/, /c/:id). 대화 이력 · 학습 방 고르기는 앱 틀의 사이드바(components/Sidebar)에 있다.
export default function Workspace() {
  const { id } = useParams() // 대화 id (없으면 새 대화)
  const { rooms, roomId, syncRoom, reload } = useWorkspace()

  // 대화를 열면 그 대화의 방으로 맞춘다
  useEffect(() => {
    if (!id) return
    getConversation(id).then((c) => {
      if (c) syncRoom(c.roomId ?? '')
    })
  }, [id, syncRoom])

  const room = rooms.find((r) => r.id === roomId)
  return <Chat convId={id} room={id ? undefined : room} onChanged={reload} />
}
