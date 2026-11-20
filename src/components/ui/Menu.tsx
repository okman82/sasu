import { useEffect, useId, useRef, useState, type ReactNode } from 'react'

// 드롭다운 메뉴 (디자인 시스템): 버튼을 누르면 펼쳐지고, ↑↓ 로 고르고 Enter, Esc · 바깥 누르기로 닫힌다.
export interface MenuItem {
  label: string
  icon?: ReactNode
  onSelect: () => void
  danger?: boolean
  disabled?: boolean
}

interface Props {
  label: string // 화면 읽기용 이름 (아이콘만 있는 버튼일 때 필수)
  trigger: ReactNode // 버튼 안 내용
  items: MenuItem[]
  align?: 'start' | 'end'
  className?: string
}

export default function Menu({ label, trigger, items, align = 'end', className }: Props) {
  const [open, setOpen] = useState(false)
  const id = useId()
  const wrap = useRef<HTMLDivElement>(null)
  const button = useRef<HTMLButtonElement>(null)
  const itemRefs = useRef<(HTMLButtonElement | null)[]>([])

  useEffect(() => {
    if (!open) return
    itemRefs.current.find((b) => b && !b.disabled)?.focus()
    const onDown = (e: MouseEvent) => !wrap.current?.contains(e.target as Node) && setOpen(false)
    document.addEventListener('mousedown', onDown)
    return () => document.removeEventListener('mousedown', onDown)
  }, [open])

  function onKey(e: React.KeyboardEvent) {
    const list = itemRefs.current.filter((b): b is HTMLButtonElement => !!b && !b.disabled)
    const i = list.indexOf(document.activeElement as HTMLButtonElement)
    if (e.key === 'Escape') {
      e.preventDefault()
      setOpen(false)
      button.current?.focus()
    } else if (e.key === 'ArrowDown') {
      e.preventDefault()
      list[(i + 1) % list.length]?.focus()
    } else if (e.key === 'ArrowUp') {
      e.preventDefault()
      list[(i - 1 + list.length) % list.length]?.focus()
    } else if (e.key === 'Tab') setOpen(false)
  }

  return (
    <div ref={wrap} className={['menu', className].filter(Boolean).join(' ')} onKeyDown={onKey}>
      <button
        ref={button}
        type="button"
        className="icon-button menu-trigger"
        aria-label={label}
        aria-haspopup="menu"
        aria-expanded={open}
        aria-controls={open ? id : undefined}
        onClick={() => setOpen((v) => !v)}
      >
        {trigger}
      </button>
      {open && (
        <div id={id} role="menu" className={`menu-list menu-${align}`}>
          {items.map((it, i) => (
            <button
              key={it.label}
              ref={(el) => {
                itemRefs.current[i] = el
              }}
              type="button"
              role="menuitem"
              className={it.danger ? 'menu-item danger' : 'menu-item'}
              disabled={it.disabled}
              onClick={() => {
                setOpen(false)
                button.current?.focus()
                it.onSelect()
              }}
            >
              {it.icon}
              {it.label}
            </button>
          ))}
        </div>
      )}
    </div>
  )
}
