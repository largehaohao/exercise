import { useCallback, useEffect, useState } from 'react'
import { fetchMe, type CloudUser } from './api/auth'
import { getStoredToken } from './api/client'
import { AccountPanel } from './components/AccountPanel'
import { AppShell, type ViewId } from './components/AppShell'
import { ensureDbReady, getDb } from './db/database'
import { ErrorProvider } from './lib/errors'
import { dbUnavailableMessage } from './lib/dbStatus'
import { todayYmd } from './lib/dates'
import { useAutoSync } from './sync/useAutoSync'
import { HistoryView } from './views/HistoryView'
import { LibraryView } from './views/LibraryView'
import { TodayView } from './views/TodayView'

export default function App() {
  const [view, setView] = useState<ViewId>('today')
  const [selectedDate, setSelectedDate] = useState(todayYmd)
  const [ready, setReady] = useState(false)
  const [dbError, setDbError] = useState<string | undefined>()
  const [accountOpen, setAccountOpen] = useState(false)
  const [cloudUser, setCloudUser] = useState<CloudUser | null>(null)
  const [dataEpoch, setDataEpoch] = useState(0)
  const mutatingDisabled = Boolean(dbError)
  const autoSync = useAutoSync(dataEpoch)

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
    ;(async () => {
      try {
        await ensureDbReady(getDb())
        if (!cancelled) setReady(true)
      } catch (err) {
        if (!cancelled) {
          setDbError(dbUnavailableMessage(err))
          setReady(true)
        }
      }
    })()
    void refreshCloudUser()
    return () => {
      cancelled = true
    }
  }, [refreshCloudUser])

  if (!ready) return <div className="boot">加载中…</div>

  return (
    <ErrorProvider>
      <AppShell
        view={view}
        onNavigate={(next) => {
          if (next === 'today') setSelectedDate(todayYmd())
          setView(next)
        }}
        banner={dbError}
        accountLabel={
          cloudUser ? `账号 · ${cloudUser.username}` : '账号与同步'
        }
        onOpenAccount={() => setAccountOpen(true)}
        syncState={autoSync.state}
      >
        {view === 'today' && (
          <TodayView
            key={`today-${dataEpoch}`}
            date={selectedDate}
            onDateChange={setSelectedDate}
            mutatingDisabled={mutatingDisabled}
          />
        )}
        {view === 'library' && (
          <LibraryView
            key={`library-${dataEpoch}`}
            mutatingDisabled={mutatingDisabled}
          />
        )}
        {view === 'history' && (
          <HistoryView
            key={`history-${dataEpoch}`}
            asOfDate={todayYmd()}
            onStartTraining={() => {
              setSelectedDate(todayYmd())
              setView('today')
            }}
            onOpenDate={(date) => {
              setSelectedDate(date)
              setView('today')
            }}
          />
        )}
      </AppShell>
      <AccountPanel
        open={accountOpen}
        onClose={() => {
          setAccountOpen(false)
          void refreshCloudUser()
          void autoSync.sync()
        }}
        onDataChanged={() => setDataEpoch((n) => n + 1)}
      />
    </ErrorProvider>
  )
}
