import { cloneElement, isValidElement, useId, type ReactElement } from 'react'

// 툴팁 (디자인 시스템): 마우스를 올리거나 키보드로 초점이 가면 짧은 설명을 보여 준다. 화면 읽기에도 연결(aria-describedby).
export default function Tooltip({ text, children, side = 'top' }: { text: string; children: ReactElement<{ 'aria-describedby'?: string }>; side?: 'top' | 'bottom' }) {
  const id = useId()
  if (!isValidElement(children)) return children
  return (
    <span className={`tip-wrap tip-${side}`}>
      {cloneElement(children, { 'aria-describedby': id })}
      <span role="tooltip" id={id} className="tip">
        {text}
      </span>
    </span>
  )
}
