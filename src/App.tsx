import { lazy, Suspense, useCallback, useEffect, useState } from 'react'
import { flushSync } from 'react-dom'
import { displayName, fetchMe, resolveAvatarUrl, type CloudUser } from './api/auth'
import { getStoredToken } from './api/client'
import { AppShell, type ViewId } from './components/AppShell'
import { ensureDbReady, getDb } from './db/database'
import { activeDbName } from './db/scopedDb'
import { ErrorProvider } from './lib/errors'
import { dbUnavailableMessage } from './lib/dbStatus'
import { todayYmd } from './lib/dates'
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
  transition.finished.then(focusPageHeading, focusPageHeading)
}

export default function App() {
  const [view, setView] = useState<ViewId>('today')
  const [selectedDate, setSelectedDate] = useState(todayYmd)
  const [ready, setReady] = useState(false)
  const [dbError, setDbError] = useState<string | undefined>()
  const [accountOpen, setAccountOpen] = useState(false)
  const [wechatTicket, setWechatTicket] = useState<string | null>(null)
  const [cloudUser, setCloudUser] = useState<CloudUser | null>(null)
  const [avatarVersion, setAvatarVersion] = useState(0)
  const [dataEpoch, setDataEpoch] = useState(0)
  const [dbName, setDbName] = useState(activeDbName)
  const mutatingDisabled = Boolean(dbError)
  const autoSync = useAutoSync(dataEpoch, dbName, () =>
    setDataEpoch((n) => n + 1),
  )

  const refreshCloudUser = useCallback(async () => {
    if (!getStoredToken()) {
      setCloudUser(null)
      return
    }
    try {
      setCloudUser(await fetchMe())
    } catch {
      setCloudUser(null)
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

  if (!ready) return (
    <div className="boot" role="status">
      加载中…
    </div>
  )

  return (
    <ErrorProvider>
      <AppShell
        view={view}
        onNavigate={(next) => {
          const direction =
            VIEW_ORDER.indexOf(next) >= VIEW_ORDER.indexOf(view)
              ? 'forward'
              : 'back'
          commitView(() => {
            if (next === 'today' && view === 'today') setSelectedDate(todayYmd())
            setView(next)
          }, direction)
        }}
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
      >
        {view === 'today' && (
          <TodayView
            key={`today-${dbName}`}
            dataEpoch={dataEpoch}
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
      {accountOpen ? (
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
            }}
            onUserUpdated={(user) => {
              setCloudUser(user)
              setAvatarVersion((v) => v + 1)
            }}
            onDataChanged={() => setDataEpoch((n) => n + 1)}
          />
        </Suspense>
      ) : null}
    </ErrorProvider>
  )
}
