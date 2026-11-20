import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from 'react'
import { useLocation } from 'react-router-dom'
import { countMessages, listConversations, listRooms } from './db'
import type { Conversation, Room } from './types'
import { freshStart } from './session'
import { SYNCED } from './sync'

// 앱 틀(사이드바)과 대화 화면이 함께 쓰는 상태: 학습 방 · 대화 목록 · 고른 방 · 사이드바 접기/서랍
export type ConvItem = Conversation & { count: number }

const ROOM_PREF = 'sasu-room' // 마지막으로 고른 학습 방 (이 기기 편의용)
const SIDEBAR_PREF = 'sasu-sidebar'
export const NARROW = '(max-width: 760px)' // 이보다 좁으면 사이드바는 서랍처럼 열고 닫는다

export function readPref(k: string) {
  try {
    return window.localStorage.getItem(k)
  } catch {
    return null
  }
}
export function writePref(k: string, v: string | null) {
  try {
    if (v) window.localStorage.setItem(k, v)
    else window.localStorage.removeItem(k)
  } catch {
    /* 무시 */
  }
}

const isNarrow = () => typeof window !== 'undefined' && !!window.matchMedia?.(NARROW).matches

interface WorkspaceState {
  rooms: Room[]
  convs: ConvItem[]
  loaded: boolean
  roomId: string
  setRoomId: (id: string) => void // 고른 방을 기억까지 한다
  syncRoom: (id: string) => void // 대화를 열 때 그 대화의 방으로 맞춘다 (기억은 안 함)
  reload: () => Promise<void>
  narrow: boolean
  collapsed: boolean // 넓은 화면: 아이콘만 보이는 좁은 막대
  toggleCollapsed: () => void
  drawer: boolean // 좁은 화면: 서랍이 열렸는지
  setDrawer: (open: boolean) => void
}

const Ctx = createContext<WorkspaceState | null>(null)

export function WorkspaceProvider({ children }: { children: ReactNode }) {
  const [rooms, setRooms] = useState<Room[]>([])
  const [convs, setConvs] = useState<ConvItem[]>([])
  const [loaded, setLoaded] = useState(false)
  const [roomId, setRoom] = useState<string>(() => new URLSearchParams(window.location.search).get('room') ?? readPref(ROOM_PREF) ?? '')
  const [narrow, setNarrow] = useState(isNarrow)
  // 새로 열었을 때는 펼쳐서 시작. 쓰는 중에는 접어 둔 상태를 기억한다
  const [collapsed, setCollapsed] = useState(() => (freshStart ? false : readPref(SIDEBAR_PREF) === 'closed'))
  const [drawer, setDrawer] = useState(false)

  const reload = useCallback(async () => {
    const [rs, cs] = await Promise.all([listRooms(), listConversations()])
    setRooms(rs)
    setConvs(await Promise.all(cs.map(async (c) => ({ ...c, count: await countMessages(c.id) }))))
    setLoaded(true)
  }, [])

  useEffect(() => {
    // v2 동기화로 다른 기기의 변경을 받아 왔으면 목록을 다시 읽는다
    window.addEventListener(SYNCED, reload)
    return () => window.removeEventListener(SYNCED, reload)
  }, [reload])

  useEffect(() => {
    const mq = window.matchMedia?.(NARROW)
    if (!mq) return
    const onChange = () => {
      setNarrow(mq.matches)
      setDrawer(false)
    }
    mq.addEventListener('change', onChange)
    return () => mq.removeEventListener('change', onChange)
  }, [])

  // 화면을 옮길 때마다 목록을 새로 읽는다 (방 만들기 · 고치기 뒤). /?room=… 으로 오면 그 방을 고른다
  const { pathname, search } = useLocation()
  useEffect(() => {
    reload()
    const r = new URLSearchParams(search).get('room')
    if (r) {
      setRoom(r)
      writePref(ROOM_PREF, r)
    }
  }, [pathname, search, reload])

  // 지운 방이 남아 있으면 "전체 대화"로
  useEffect(() => {
    if (roomId && loaded && !rooms.some((r) => r.id === roomId)) setRoom('')
  }, [rooms, roomId, loaded])

  const value = useMemo<WorkspaceState>(
    () => ({
      rooms,
      convs,
      loaded,
      roomId,
      setRoomId: (id) => {
        setRoom(id)
        writePref(ROOM_PREF, id || null)
      },
      syncRoom: setRoom,
      reload,
      narrow,
      collapsed,
      toggleCollapsed: () =>
        setCollapsed((c) => {
          writePref(SIDEBAR_PREF, c ? null : 'closed')
          return !c
        }),
      drawer,
      setDrawer,
    }),
    [rooms, convs, loaded, roomId, reload, narrow, collapsed, drawer],
  )
  return <Ctx.Provider value={value}>{children}</Ctx.Provider>
}

export function useWorkspace() {
  const v = useContext(Ctx)
  if (!v) throw new Error('WorkspaceProvider 밖에서 썼어요')
  return v
}
