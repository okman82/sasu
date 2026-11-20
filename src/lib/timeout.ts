// 오래 걸리는 일을 기다리되, 정한 시간이 지나면 대신 값으로 넘어간다 (원래 일은 계속 돌고, 끝나면 그쪽이 알린다)
export function withTimeout<T>(work: Promise<T>, ms: number, fallback: T): Promise<T> {
  return new Promise<T>((resolve) => {
    const timer = setTimeout(() => resolve(fallback), ms)
    work.then(
      (v) => {
        clearTimeout(timer)
        resolve(v)
      },
      () => {
        clearTimeout(timer)
        resolve(fallback)
      },
    )
  })
}

// 로그인 상태 · 저장된 키가 늦게 도착했을 때 화면에 알리는 신호
export const AUTH_CHANGED = 'sasu-auth-changed'
