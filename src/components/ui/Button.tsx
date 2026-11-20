import type { ButtonHTMLAttributes, ReactNode } from 'react'

// 버튼 (디자인 시스템). 모양은 index.css 의 button 규칙 + 변형 클래스 — 기존 화면의 버튼과 똑같이 보인다.
export type ButtonVariant = 'primary' | 'secondary' | 'ghost' | 'danger' | 'accent'

interface Props extends ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: ButtonVariant
  size?: 'sm' | 'md'
  icon?: ReactNode
  loading?: boolean
}

export default function Button({ variant = 'primary', size = 'md', icon, loading, className, children, disabled, type = 'button', ...rest }: Props) {
  const cls = [variant !== 'primary' && variant, size === 'sm' && 'small', loading && 'is-loading', className].filter(Boolean).join(' ')
  return (
    <button type={type} className={cls || undefined} disabled={disabled || loading} aria-busy={loading || undefined} {...rest}>
      {loading ? <span className="spinner" aria-hidden /> : icon}
      {children}
    </button>
  )
}
