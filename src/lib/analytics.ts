// 방문 통계 (Vercel Web Analytics): 쿠키 없음 · 개인 식별 없음.
// 화면 주소만 보내고, 대화 · 방 id 는 지워서 보낸다. 내 PC(localhost)에서는 켜지 않는다.
import type { BeforeSendEvent } from '@vercel/analytics/react'

export function analyticsEnabled(prod: boolean, hostname: string) {
  return prod && hostname.endsWith('.vercel.app')
}

export function anonymizeUrl(url: string) {
  try {
    const u = new URL(url)
    const path = u.pathname
      .replace(/^\/c\/[^/]+/, '/c/:id')
      .replace(/^\/room\/(?!new$)[^/]+/, '/room/:id')
    return `${u.origin}${path}` // 검색어 · # 뒤는 보내지 않는다
  } catch {
    return url
  }
}

export function beforeSend(event: BeforeSendEvent): BeforeSendEvent {
  return { ...event, url: anonymizeUrl(event.url) }
}
