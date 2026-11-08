import { useEffect, useState } from 'react'
import { CHAT_MODELS, modelInfo } from '../lib/models'
import { fetchAvailability, type ModelAvailability } from '../lib/ai'

export function MultiplierBadge({ id }: { id: string }) {
  const m = modelInfo(id)?.multiplier ?? 1
  const tone = m <= 0.5 ? 'low' : m <= 1 ? 'mid' : 'high'
  return <span className={`mult mult-${tone}`}>×{m}</span>
}

export function useAvailability() {
  const [a, setA] = useState<ModelAvailability | null>(null)
  useEffect(() => {
    let alive = true
    fetchAvailability().then((r) => alive && setA(r))
    return () => {
      alive = false
    }
  }, [])
  return a
}

export function statusOf(id: string, a: ModelAvailability | null): 'ok' | 'locked' | 'missing' | 'unknown' {
  if (!a) return 'unknown'
  if (a.locked.includes(id)) return 'locked'
  if (a.missing.includes(id)) return 'missing'
  return a.available.includes(id) ? 'ok' : 'unknown'
}

const STATUS_TEXT = { locked: ' (쓸 수 없음)', missing: ' (지금 Codyssey에 없음)', ok: '', unknown: '' }

// 고르기 상자: 회사별로 묶고, 배수와 쓸 수 있는지를 함께 보여 준다.
export default function ModelPicker({
  value,
  onChange,
  recommended,
  id,
  label = '모델',
}: {
  value: string
  onChange: (id: string) => void
  recommended?: string
  id: string
  label?: string
}) {
  const a = useAvailability()
  const vendors = ['OpenAI', 'Anthropic', 'Google'] as const
  const info = modelInfo(value)
  return (
    <div className="model-picker">
      <label htmlFor={id} className="sr-only">
        {label}
      </label>
      <select id={id} value={value} onChange={(e) => onChange(e.target.value)}>
        {vendors.map((v) => (
          <optgroup key={v} label={v}>
            {CHAT_MODELS.filter((m) => m.vendor === v).map((m) => {
              const s = statusOf(m.id, a)
              return (
                <option key={m.id} value={m.id} disabled={s === 'locked' || s === 'missing'}>
                  {m.label} · ×{m.multiplier}
                  {m.id === recommended ? ' · 추천' : ''}
                  {STATUS_TEXT[s]}
                </option>
              )
            })}
          </optgroup>
        ))}
      </select>
      {info && (
        <span className="model-note">
          <MultiplierBadge id={value} /> {info.note}
        </span>
      )}
    </div>
  )
}
