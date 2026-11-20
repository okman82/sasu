import { Component, type ErrorInfo, type ReactNode } from 'react'

// 화면을 그리다 오류가 나면 빈(검은) 화면 대신 안내와 버튼을 보인다. 키 · 학습 기록은 건드리지 않는다.
export default class BootErrorBoundary extends Component<{ children: ReactNode }, { error: Error | null }> {
  state = { error: null as Error | null }

  static getDerivedStateFromError(error: Error) {
    return { error }
  }

  componentDidCatch(error: Error, info: ErrorInfo) {
    console.error('사수 화면 오류', error, info.componentStack)
  }

  render() {
    const { error } = this.state
    if (!error) return this.props.children
    const reset = (window as unknown as { __sasuResetCaches?: () => void }).__sasuResetCaches
    return (
      <section className="boot-error" role="alert">
        <h1>화면을 그리지 못했어요</h1>
        <p>다시 열어 보고, 계속되면 "앱 파일 새로 받기"를 눌러 주세요. 키 · 학습 기록은 지워지지 않아요.</p>
        <div className="boot-error-actions">
          <button type="button" className="secondary" onClick={() => window.location.reload()}>
            다시 열기
          </button>
          <button type="button" className="accent" onClick={() => (reset ? reset() : window.location.reload())}>
            앱 파일 새로 받기
          </button>
        </div>
        <details>
          <summary>오류 내용 (문의할 때 알려 주세요)</summary>
          <pre>{String(error.message || error)}</pre>
        </details>
      </section>
    )
  }
}
