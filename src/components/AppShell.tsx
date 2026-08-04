import type { ReactNode } from 'react'
import { ErrorBanner } from './ErrorBanner'
import { Icon, type IconName } from './Icon'

export type ViewId = 'today' | 'library' | 'history'

const NAV: { id: ViewId; label: string; icon: IconName }[] = [
  { id: 'today', label: '今日', icon: 'calendar' },
  { id: 'library', label: '动作库', icon: 'library' },
  { id: 'history', label: '历史', icon: 'history' },
]

export function AppShell(props: {
  view: ViewId
  onNavigate: (view: ViewId) => void
  banner?: string
  accountLabel?: string
  onOpenAccount?: () => void
  children: ReactNode
}) {
  return (
    <div className={props.banner ? 'app-shell has-banner' : 'app-shell'}>
      {props.banner ? <ErrorBanner message={props.banner} /> : null}
      <aside className="sidebar">
        <div className="app-brand">
          <span className="app-mark" aria-hidden="true">
            <Icon name="spark" size={14} />
          </span>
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
              aria-current={props.view === item.id ? 'page' : undefined}
              onClick={() => props.onNavigate(item.id)}
            >
              <span className="nav-icon" aria-hidden="true">
                <Icon name={item.icon} size={16} />
              </span>
              <span className="nav-label">{item.label}</span>
            </button>
          ))}
        </nav>
        {props.onOpenAccount ? (
          <div className="sidebar-footer">
            <button
              type="button"
              className="nav-item account-nav"
              onClick={props.onOpenAccount}
            >
              <span className="nav-label">
                {props.accountLabel ?? '账号与同步'}
              </span>
            </button>
          </div>
        ) : null}
      </aside>
      <main className="main">
        <div className="page-content">{props.children}</div>
      </main>
    </div>
  )
}
