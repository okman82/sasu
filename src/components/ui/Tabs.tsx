import { useId, useRef, useState, type ReactNode } from 'react'

// 탭 (디자인 시스템): ←→ 로 옮기고, 고른 탭의 내용만 보인다 (tablist · tab · tabpanel).
export interface TabItem {
  id: string
  label: string
  content: ReactNode
}

export default function Tabs({ label, items, initial }: { label: string; items: TabItem[]; initial?: string }) {
  const [active, setActive] = useState(initial ?? items[0]?.id)
  const base = useId()
  const refs = useRef<(HTMLButtonElement | null)[]>([])
  function onKey(e: React.KeyboardEvent, i: number) {
    const d = e.key === 'ArrowRight' ? 1 : e.key === 'ArrowLeft' ? -1 : 0
    if (!d) return
    e.preventDefault()
    const next = (i + d + items.length) % items.length
    setActive(items[next].id)
    refs.current[next]?.focus()
  }
  return (
    <div className="tabs">
      <div role="tablist" aria-label={label} className="tab-list">
        {items.map((t, i) => (
          <button
            key={t.id}
            ref={(el) => {
              refs.current[i] = el
            }}
            type="button"
            role="tab"
            id={`${base}-tab-${t.id}`}
            aria-selected={t.id === active}
            aria-controls={`${base}-panel-${t.id}`}
            tabIndex={t.id === active ? 0 : -1}
            className={t.id === active ? 'tab on' : 'tab'}
            onClick={() => setActive(t.id)}
            onKeyDown={(e) => onKey(e, i)}
          >
            {t.label}
          </button>
        ))}
      </div>
      {items.map((t) => (
        <div key={t.id} role="tabpanel" id={`${base}-panel-${t.id}`} aria-labelledby={`${base}-tab-${t.id}`} hidden={t.id !== active} className="tab-panel">
          {t.content}
        </div>
      ))}
    </div>
  )
}
