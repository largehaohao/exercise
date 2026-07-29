import type { ReactNode } from 'react'
import { ErrorBanner } from './ErrorBanner'

export type ViewId = 'today' | 'library' | 'history'

const NAV: { id: ViewId; label: string }[] = [
  { id: 'today', label: '今日' },
  { id: 'library', label: '动作库' },
  { id: 'history', label: '历史' },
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
        <div className="app-title">每日训练</div>
        <nav>
          {NAV.map((item) => (
            <button
              key={item.id}
              type="button"
              className={props.view === item.id ? 'nav-item active' : 'nav-item'}
              onClick={() => props.onNavigate(item.id)}
            >
              {item.label}
            </button>
          ))}
        </nav>
      </aside>
      <main className="main">{props.children}</main>
    </div>
  )
}
