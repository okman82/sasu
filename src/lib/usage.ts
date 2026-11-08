// 이번 달 사용량 계산.
// Codyssey 는 개인 키로 사용량을 조회할 수 없다 (2026-11-08 확인: 사용량 경로 모두 403 public_api_scope_denied).
// 그래서 이 기기에서 쓴 양을 세고, 사용자가 콘솔(학습 네이토 화면)의 숫자를 넣으면 그 숫자를 기준점으로 이어서 센다.
import type { Settings, UsageRecord } from './types'

export function syncedUsage(rows: Pick<UsageRecord, 'at' | 'charged'>[], sync: Settings['usageSync'], month: string) {
  const sum = (rs: Pick<UsageRecord, 'charged'>[]) => rs.reduce((s, r) => s + r.charged, 0)
  if (sync && sync.month === month) return sync.value + sum(rows.filter((r) => r.at > sync.at))
  return sum(rows)
}

export function isSynced(sync: Settings['usageSync'], month: string) {
  return !!sync && sync.month === month
}
