import { Component, type ErrorInfo, type ReactNode } from 'react'

type Props = {
  children: ReactNode
  /** What failed to appear, e.g. "账号面板". Omit for the whole app. */
  part?: string
}

/**
 * Keeps one broken part from blanking the whole app. The usual cause is a
 * lazily loaded chunk that cannot be fetched, either offline or because a new
 * version was deployed while this tab stayed open; a reload fixes both.
 */
export class ErrorBoundary extends Component<Props, { failed: boolean }> {
  state = { failed: false }

  static getDerivedStateFromError() {
    return { failed: true }
  }

  componentDidCatch(error: unknown, info: ErrorInfo) {
    console.error(error, info.componentStack)
  }

  render() {
    if (!this.state.failed) return this.props.children
    return (
      <div className={this.props.part ? 'crash crash-part' : 'crash'} role="alert">
        <h2>{this.props.part ? `${this.props.part}没能打开` : '页面出了点问题'}</h2>
        <p>可能是网络中断或刚发布了新版本。训练数据仍保存在本机，刷新后可继续。</p>
        <button
          type="button"
          className="button-primary"
          onClick={() => window.location.reload()}
        >
          刷新页面
        </button>
      </div>
    )
  }
}
