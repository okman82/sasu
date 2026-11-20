import { createContext, useCallback, useContext, useRef, useState, type ReactNode } from 'react'
import { CheckCircle2, Info, TriangleAlert, X } from 'lucide-react'

// 토스트 알림 (디자인 시스템): 화면 아래에 잠깐 떴다 사라진다. 화면 읽기에도 알린다 (aria-live).
export type ToastKind = 'info' | 'success' | 'error'
interface ToastItem {
  id: number
  kind: ToastKind
  message: string
}

const ToastContext = createContext<(message: string, kind?: ToastKind) => void>(() => {})
export const useToast = () => useContext(ToastContext)

const ICONS = { info: Info, success: CheckCircle2, error: TriangleAlert }

export function ToastProvider({ children }: { children: ReactNode }) {
  const [items, setItems] = useState<ToastItem[]>([])
  const next = useRef(1)
  const remove = useCallback((id: number) => setItems((list) => list.filter((t) => t.id !== id)), [])
  const show = useCallback(
    (message: string, kind: ToastKind = 'info') => {
      const id = next.current++
      setItems((list) => [...list.slice(-2), { id, kind, message }]) // 많아야 3개
      setTimeout(() => remove(id), kind === 'error' ? 6000 : 3500)
    },
    [remove],
  )
  return (
    <ToastContext.Provider value={show}>
      {children}
      <div className="toasts" role="status" aria-live="polite">
        {items.map((t) => {
          const Icon = ICONS[t.kind]
          return (
            <div key={t.id} className={`toast toast-${t.kind}`}>
              <Icon size={16} aria-hidden />
              <span>{t.message}</span>
              <button type="button" className="icon-button" onClick={() => remove(t.id)} aria-label="알림 닫기">
                <X size={14} aria-hidden />
              </button>
            </div>
          )
        })}
      </div>
    </ToastContext.Provider>
  )
}
