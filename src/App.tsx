import { lazy, Suspense, useCallback, useEffect, useRef, useState } from 'react'
import { flushSync } from 'react-dom'
import { displayName, fetchMe, resolveAvatarUrl, type CloudUser } from './api/auth'
import { ApiError, getStoredToken } from './api/client'
import { AppShell, type ViewId } from './components/AppShell'
import { ErrorBoundary } from './components/ErrorBoundary'
import { CommandPalette } from './components/CommandPalette'
import { ShortcutSheet } from './components/ShortcutSheet'
import { ensureDbReady, getDb } from './db/database'
import { activeDbName } from './db/scopedDb'
import { ErrorProvider } from './lib/errors'
import { dbUnavailableMessage } from './lib/dbStatus'
import { todayYmd } from './lib/dates'
import { isComposing } from './lib/keyboard'
import { applyTheme, getStoredTheme, type ThemeMode } from './lib/theme'
import { useAutoSync } from './sync/useAutoSync'
import { HistoryView } from './views/HistoryView'
import { LibraryView } from './views/LibraryView'
import { TodayView } from './views/TodayView'

const AccountPanel = lazy(() =>
  import('./components/AccountPanel').then((m) => ({ default: m.AccountPanel })),
)

const VIEW_ORDER: ViewId[] = ['today', 'library', 'history']

function focusPageHeading() {
  const heading = document.querySelector<HTMLElement>('.page-content h1')
  if (!heading) return
  heading.tabIndex = -1
  heading.focus({ preventScroll: true })
}

function commitView(update: () => void, direction: 'forward' | 'back') {
  const reduceMotion =
    typeof window.matchMedia === 'function' &&
    window.matchMedia('(prefers-reduced-motion: reduce)').matches
  if (reduceMotion || typeof document.startViewTransition !== 'function') {
    flushSync(update)
    focusPageHeading()
    return
  }
  document.documentElement.dataset.navDirection = direction
  const transition = document.startViewTransition(() => {
    flushSync(update)
  })
  // Rejects when the transition is skipped (hidden tab, rapid navigation).
  transition.ready.catch(() => {})
  transition.finished.then(focusPageHeading, focusPageHeading)
}

/** How long the app must sit unused before a new day moves it off yesterday. */
const DAY_ROLLOVER_IDLE_MS = 30 * 60_000

/**
 * Calls back with the new date once the calendar day has changed. A workout
 * that runs past midnight is left alone; only an app that was sitting idle
 * (the tab or installed app reopened next morning) is moved on.
 */
function useDayRollover(onNewDay: (previous: string, today: string) => void) {
  const callback = useRef(onNewDay)
  callback.current = onNewDay
  useEffect(() => {
    let day = todayYmd()
    let lastUsed = Date.now()
    const touch = () => {
      lastUsed = Date.now()
    }
    const check = () => {
      if (document.visibilityState === 'hidden') return
      const today = todayYmd()
      if (today === day || Date.now() - lastUsed < DAY_ROLLOVER_IDLE_MS) return
      const previous = day
      day = today
      callback.current(previous, today)
    }
    const timer = window.setInterval(check, 60_000)
    document.addEventListener('visibilitychange', check)
    window.addEventListener('pointerdown', touch, { passive: true })
    window.addEventListener('keydown', touch)
    return () => {
      window.clearInterval(timer)
      document.removeEventListener('visibilitychange', check)
      window.removeEventListener('pointerdown', touch)
      window.removeEventListener('keydown', touch)
    }
  }, [])
}

export default function App() {
  const [view, setView] = useState<ViewId>('today')
  const [selectedDate, setSelectedDate] = useState(todayYmd)
  const [ready, setReady] = useState(false)
  const [dbError, setDbError] = useState<string | undefined>()
  const [accountOpen, setAccountOpen] = useState(false)
  const [commandOpen, setCommandOpen] = useState(false)
  const [shortcutsOpen, setShortcutsOpen] = useState(false)
  const [wechatTicket, setWechatTicket] = useState<string | null>(null)
  const [cloudUser, setCloudUser] = useState<CloudUser | null>(null)
  const [avatarVersion, setAvatarVersion] = useState(0)
  const [dataEpoch, setDataEpoch] = useState(0)
  const [dbName, setDbName] = useState(activeDbName)
  const [theme, setTheme] = useState<ThemeMode>(getStoredTheme)
  const mutatingDisabled = Boolean(dbError)
  const autoSync = useAutoSync(dataEpoch, dbName, () =>
    setDataEpoch((n) => n + 1),
  )

  useDayRollover((previous, today) => {
    setSelectedDate((date) => (date === previous ? today : date))
  })

  const navigate = useCallback(
    (next: ViewId) => {
      const direction =
        VIEW_ORDER.indexOf(next) >= VIEW_ORDER.indexOf(view) ? 'forward' : 'back'
      commitView(() => {
        if (next === 'today' && view === 'today') setSelectedDate(todayYmd())
        setView(next)
      }, direction)
    },
    [view],
  )

  const refreshCloudUser = useCallback(async () => {
    if (!getStoredToken()) {
      setCloudUser(null)
      return
    }
    try {
      setCloudUser(await fetchMe())
    } catch (err) {
      // Being offline is not being signed out.
      if (err instanceof ApiError && (err.status === 401 || err.status === 403)) {
        setCloudUser(null)
      }
    }
  }, [])

  useEffect(() => {
    let cancelled = false
    setReady(false)
    ;(async () => {
      try {
        await ensureDbReady(getDb())
        if (!cancelled) {
          setDbError(undefined)
          setReady(true)
        }
      } catch (err) {
        if (!cancelled) {
          setDbError(dbUnavailableMessage(err))
          setReady(true)
        }
      }
    })()
    return () => {
      cancelled = true
    }
  }, [dbName])

  useEffect(() => {
    void refreshCloudUser()
  }, [refreshCloudUser])

  useEffect(() => {
    applyTheme(theme)
  }, [theme])

  useEffect(() => {
    document.title =
      view === 'today'
        ? '今日训练 — 每日训练'
        : view === 'library'
          ? '动作库 — 每日训练'
          : '历史统计 — 每日训练'
  }, [view])

  useEffect(() => {
    const match = /^#wechat_ticket=([a-f0-9]{64})$/.exec(window.location.hash)
    if (!match) return
    window.history.replaceState(window.history.state, '', window.location.pathname + window.location.search)
    setWechatTicket(match[1])
    setAccountOpen(true)
  }, [])

  // Global ⌘K / Ctrl+K command palette and single-key shortcuts.
  useEffect(() => {
    function onKeyDown(e: KeyboardEvent) {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault()
        // Opening it on top of another dialog would act on the page behind.
        setCommandOpen((v) =>
          v ? false : !document.querySelector('[role="dialog"]'),
        )
        return
      }
      if (e.metaKey || e.ctrlKey || e.altKey) return
      const target = e.target
      if (
        target instanceof HTMLElement &&
        target.matches('input, textarea, select, [contenteditable="true"]')
      ) {
        return
      }
      if (document.querySelector('[role="dialog"]')) return
      if (isComposing(e)) return

      if (e.key === '1') {
        e.preventDefault()
        navigate('today')
      } else if (e.key === '2') {
        e.preventDefault()
        navigate('library')
      } else if (e.key === '3') {
        e.preventDefault()
        navigate('history')
      } else if (e.key.toLowerCase() === 't') {
        e.preventDefault()
        setSelectedDate(todayYmd())
        if (view !== 'today') navigate('today')
      } else if (e.key.toLowerCase() === 'd') {
        e.preventDefault()
        setTheme((prev) => (prev === 'dark' ? 'light' : 'dark'))
      } else if (e.key === '?') {
        e.preventDefault()
        setShortcutsOpen((v) => !v)
      }
    }
    window.addEventListener('keydown', onKeyDown)
    return () => window.removeEventListener('keydown', onKeyDown)
  }, [navigate, view])

  if (!ready)
    return (
      <div className="boot-skeleton" role="status" aria-label="加载中…">
        <div className="boot-skel-head">
          <div className="boot-skel-title">
            <span className="skel-line skel-h1" />
            <span className="skel-line skel-sub" />
          </div>
          <div className="boot-skel-card" />
        </div>
        <div className="boot-skel-strip">
          {Array.from({ length: 7 }, (_, i) => (
            <span key={i} className="skel-tile" />
          ))}
        </div>
        <div className="boot-skel-list">
          <span className="skel-row" />
          <span className="skel-row" />
          <span className="skel-row" />
        </div>
      </div>
    )

  return (
    <ErrorProvider>
      <AppShell
        view={view}
        onNavigate={navigate}
        banner={dbError}
        accountLabel={
          cloudUser ? `账号 · ${displayName(cloudUser)}` : '账号与同步'
        }
        accountName={cloudUser ? displayName(cloudUser) : undefined}
        accountAvatarUrl={
          cloudUser
            ? resolveAvatarUrl(cloudUser.avatarUrl, avatarVersion)
            : undefined
        }
        onOpenAccount={() => setAccountOpen(true)}
        syncState={autoSync.state}
        theme={theme}
        onToggleTheme={() => setTheme((prev) => (prev === 'dark' ? 'light' : 'dark'))}
        onOpenCommand={() => setCommandOpen(true)}
      >
        {view === 'today' && (
          <TodayView
            key={`today-${dbName}`}
            dataEpoch={dataEpoch}
            theme={theme}
            date={selectedDate}
            onDateChange={setSelectedDate}
            mutatingDisabled={mutatingDisabled}
          />
        )}
        {view === 'library' && (
          <LibraryView
            key={`library-${dbName}`}
            dataEpoch={dataEpoch}
            mutatingDisabled={mutatingDisabled}
            onOpenToday={() => {
              commitView(() => {
                setSelectedDate(todayYmd())
                setView('today')
              }, 'back')
            }}
          />
        )}
        {view === 'history' && (
          <HistoryView
            key={`history-${dbName}`}
            dataEpoch={dataEpoch}
            asOfDate={todayYmd()}
            onStartTraining={() => {
              commitView(() => {
                setSelectedDate(todayYmd())
                setView('today')
              }, 'back')
            }}
            onOpenDate={(date) => {
              commitView(() => {
                setSelectedDate(date)
                setView('today')
              }, 'back')
            }}
          />
        )}
      </AppShell>
      {commandOpen ? (
        <CommandPalette
          open={commandOpen}
          theme={theme}
          mutatingDisabled={mutatingDisabled}
          onClose={() => setCommandOpen(false)}
          onNavigate={navigate}
          onSelectDate={setSelectedDate}
          onToggleTheme={() => setTheme((prev) => (prev === 'dark' ? 'light' : 'dark'))}
          onOpenAccount={() => setAccountOpen(true)}
          onOpenShortcuts={() => setShortcutsOpen(true)}
          onDataChanged={() => setDataEpoch((n) => n + 1)}
        />
      ) : null}
      {shortcutsOpen ? (
        <ShortcutSheet
          open={shortcutsOpen}
          onClose={() => setShortcutsOpen(false)}
        />
      ) : null}
      {accountOpen ? (
        <ErrorBoundary part="账号面板">
        <Suspense fallback={null}>
          <AccountPanel
            open={accountOpen}
            wechatTicket={wechatTicket}
            onWechatConsumed={() => setWechatTicket(null)}
            syncConflict={autoSync.state.status === 'conflict'}
            onClose={() => {
              setAccountOpen(false)
              setWechatTicket(null)
              setDbName(activeDbName())
              void refreshCloudUser()
              // Signing back in to the same account changes neither the
              // database nor its data, so nothing else would restart sync.
              void autoSync.sync({ ignoreHold: true })
            }}
            onUserUpdated={(user) => {
              setCloudUser(user)
              setAvatarVersion((v) => v + 1)
            }}
            onDataChanged={() => setDataEpoch((n) => n + 1)}
          />
        </Suspense>
        </ErrorBoundary>
      ) : null}
    </ErrorProvider>
  )
}
