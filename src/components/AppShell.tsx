import type { ReactNode } from 'react'
import { ErrorBanner } from './ErrorBanner'

export type ViewId = 'today' | 'library' | 'history'

const NAV: { id: ViewId; label: string; icon: string }[] = [
  { id: 'today', label: '今日', icon: '✓' },
  { id: 'library', label: '动作库', icon: '⌘' },
  { id: 'history', label: '历史', icon: '◷' },
]

export function AppShell(props: {
  view: ViewId
  onNavigate: (view: ViewId) => void
  banner?: string
  children: ReactNode
}) {
  return (
    <div className="app-shell">
      {props.banner ? <ErrorBanner message={props.banner} /> : null}
      <aside className="sidebar">
        <div className="app-brand">
          <span className="app-mark" aria-hidden>✦</span>
          <div>
            <div className="app-title">每日训练</div>
            <div className="app-subtitle">TRAINING LOG</div>
          </div>
        </div>
        <nav aria-label="主导航">
          {NAV.map((item) => (
            <button
              key={item.id}
              type="button"
              className={props.view === item.id ? 'nav-item active' : 'nav-item'}
              onClick={() => props.onNavigate(item.id)}
            >
              <span className="nav-icon" aria-hidden>{item.icon}</span>
              <span>{item.label}</span>
            </button>
          ))}
        </nav>
      </aside>
      <main className="main">
        <div className="page-content">{props.children}</div>
      </main>
    </div>
  )
}
