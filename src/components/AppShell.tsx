import type { ReactNode } from 'react'
import type { ThemeMode } from '../lib/theme'
import type { SyncState } from '../sync/useAutoSync'
import { ErrorBanner } from './ErrorBanner'
import { Icon, type IconName } from './Icon'

export type ViewId = 'today' | 'library' | 'history'

function syncText(state: SyncState): string | null {
  switch (state.status) {
    case 'syncing':
      return '同步中…'
    case 'conflict':
      return '有冲突待处理'
    // Says what it means for the user: the work is safe locally and will go up
    // by itself. A bare "同步失败" reads like the edit was lost.
    case 'error':
      return '待同步 · 本地已保存'
    case 'expired':
      return '登录已过期'
    case 'idle':
      return state.lastSyncedAt
        ? `已同步 ${new Date(state.lastSyncedAt).toLocaleTimeString('zh-CN', {
            hour: '2-digit',
            minute: '2-digit',
          })}`
        : '已同步'
    default:
      return null
  }
}

/** Surfaces sync state in the shell so it is not hidden behind the account
 *  panel — users otherwise had no way to tell local from synced. It is always
 *  a button: the status is the label and tapping it is how you read the detail.
 *  DESIGN.md bans status-only chips with no verb. */
function SyncStatus(props: {
  state: SyncState
  onOpenAccount?: () => void
}) {
  const text = syncText(props.state)
  if (!text) return null
  const tone =
    props.state.status === 'error' ||
    props.state.status === 'conflict' ||
    props.state.status === 'expired'
      ? 'warn'
      : 'ok'
  const interactive = Boolean(props.onOpenAccount)
  const iconClass = `sync-status-icon${
    props.state.status === 'syncing' ? ' is-syncing' : ''
  }`
  // The status stays a live region even when it is also a button; otherwise
  // sync state changes would be silent to screen readers.
  return (
    <p
      className={`sync-status sync-status-${tone}${interactive ? ' sync-status-action' : ''}`}
      role="status"
      aria-live="polite"
      title={
        props.state.status === 'error'
          ? `${props.state.message}（更改已保存在本机，联网后会自动上传）`
          : props.state.status === 'conflict'
            ? '打开账号面板以选择保留云端或本机'
            : props.state.status === 'expired'
              ? '重新登录后继续同步，更改已保存在本机'
              : '打开账号与同步'
      }
    >
      {interactive ? (
        <button
          type="button"
          className="sync-status-button"
          onClick={props.onOpenAccount}
        >
          <span className={iconClass} aria-hidden="true">
            <Icon name="cloud" size={13} />
          </span>
          <span className="sync-status-text">{text}</span>
        </button>
      ) : (
        <>
          <span className={iconClass} aria-hidden="true">
            <Icon name="cloud" size={13} />
          </span>
          <span className="sync-status-text">{text}</span>
        </>
      )}
    </p>
  )
}

const NAV: { id: ViewId; label: string; icon: IconName; keyHint: string }[] = [
  { id: 'today', label: '今日', icon: 'calendar', keyHint: '1' },
  { id: 'library', label: '动作库', icon: 'library', keyHint: '2' },
  { id: 'history', label: '历史', icon: 'history', keyHint: '3' },
]

export function AppShell(props: {
  view: ViewId
  onNavigate: (view: ViewId) => void
  banner?: string
  accountLabel?: string
  accountName?: string
  accountAvatarUrl?: string
  onOpenAccount?: () => void
  syncState?: SyncState
  theme?: ThemeMode
  onToggleTheme?: () => void
  onOpenCommand?: () => void
  children: ReactNode
}) {
  return (
    <div className={props.banner ? 'app-shell has-banner' : 'app-shell'}>
      {props.banner ? <ErrorBanner message={props.banner} /> : null}
      <aside className="sidebar">
        <div className="app-brand">
          <span className="app-mark" aria-hidden="true">
            <Icon name="dumbbell" size={23} />
          </span>
          <div>
            <div className="app-title">每日训练</div>
            <div className="app-tagline">TRAINING LOG</div>
          </div>
        </div>
        <nav aria-label="主导航">
          <p className="sidebar-section-label">工作区</p>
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
              <kbd className="nav-kbd" aria-hidden="true">{item.keyHint}</kbd>
            </button>
          ))}
        </nav>
        <div className="sidebar-footnote"><Icon name="check" size={14} /><span>本地优先 · 离线可用</span></div>
      </aside>
      <main className="main">
        {props.onOpenAccount ? (
          <div className="main-header">
            <div className="main-context" aria-hidden="true">
              <span>工作台</span>
              <Icon name="chevronRight" size={12} />
              <strong>{NAV.find((item) => item.id === props.view)?.label}</strong>
            </div>
            {props.syncState ? (
              <SyncStatus
                state={props.syncState}
                onOpenAccount={props.onOpenAccount}
              />
            ) : null}
            {props.onOpenCommand ? (
              <button
                type="button"
                className="cmd-trigger"
                onClick={props.onOpenCommand}
                aria-label="打开快捷命令面板"
                title="快捷命令 (⌘K)"
              >
                <Icon name="search" size={14} />
                <kbd>⌘K</kbd>
              </button>
            ) : null}
            {props.onToggleTheme && props.theme ? (
              <button
                type="button"
                className="theme-toggle"
                onClick={props.onToggleTheme}
                aria-label={props.theme === 'dark' ? '切换到浅色主题' : '切换到深色主题'}
                title={props.theme === 'dark' ? '切换到浅色主题 (D)' : '切换到深色主题 (D)'}
              >
                <Icon name={props.theme === 'dark' ? 'sun' : 'moon'} size={15} />
                <span className="theme-toggle-label">
                  {props.theme === 'dark' ? '浅色' : '深色'}
                </span>
              </button>
            ) : null}
            <button
              type="button"
              className="account-button"
              onClick={props.onOpenAccount}
              // The label is hidden on narrow screens, so the accessible name
              // has to live on the button itself.
              aria-label={props.accountLabel ?? '账号与同步'}
            >
              <span className="nav-avatar" aria-hidden="true">
                {props.accountAvatarUrl ? (
                  <img
                    className="nav-avatar-image"
                    src={props.accountAvatarUrl}
                    alt=""
                  />
                ) : (
                  <Icon name="user" size={15} />
                )}
              </span>
              <span className="account-button-label">
                {props.accountName ?? props.accountLabel ?? '账号与同步'}
              </span>
            </button>
          </div>
        ) : null}
        <div className="page-content">{props.children}</div>
      </main>
    </div>
  )
}
