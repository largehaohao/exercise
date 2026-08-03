import { useCallback, useEffect, useState } from 'react'
import { AppShell, type ViewId } from './components/AppShell'
import { ensureDbReady, getDb } from './db/database'
import { getActiveUserId, setActiveUserId as setCurrentUserId } from './db/usersRepo'
import { seedIfEmpty } from './db/seed'
import { normalizeCategories } from './db/categoriesRepo'
import { ErrorProvider } from './lib/errors'
import { dbUnavailableMessage } from './lib/dbStatus'
import { todayYmd } from './lib/dates'
import { HistoryView } from './views/HistoryView'
import { LibraryView } from './views/LibraryView'
import { TodayView } from './views/TodayView'

export default function App() {
  const db = getDb()
  const [view, setView] = useState<ViewId>('today')
  const [selectedDate, setSelectedDate] = useState(todayYmd)
  const [ready, setReady] = useState(false)
  const [dbError, setDbError] = useState<string | undefined>()
  const [activeUserId, setActiveUserId] = useState<number | null>(null)
  const [userEpoch, setUserEpoch] = useState(0)
  const mutatingDisabled = Boolean(dbError)

  useEffect(() => {
    let cancelled = false
    ;(async () => {
      try {
        await ensureDbReady(db)
        const userId = await getActiveUserId(db)
        if (!cancelled) {
          setActiveUserId(userId)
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
  }, [db])

  const handleUserChange = useCallback(
    async (userId: number) => {
      try {
        await setCurrentUserId(db, userId)
        await seedIfEmpty(db)
        await normalizeCategories(db)
        setActiveUserId(userId)
        setUserEpoch((epoch) => epoch + 1)
        setSelectedDate(todayYmd())
      } catch (err) {
        setDbError(dbUnavailableMessage(err))
      }
    },
    [db],
  )

  if (!ready || activeUserId == null) return <div className="boot">加载中…</div>

  const viewKey = `${activeUserId}-${userEpoch}`

  return (
    <ErrorProvider>
      <AppShell
        view={view}
        onNavigate={(next) => {
          if (next === 'today') setSelectedDate(todayYmd())
          setView(next)
        }}
        banner={dbError}
        db={db}
        activeUserId={activeUserId}
        onUserChange={(userId) => {
          void handleUserChange(userId)
        }}
        mutatingDisabled={mutatingDisabled}
      >
        {view === 'today' && (
          <TodayView
            key={`today-${viewKey}`}
            date={selectedDate}
            onDateChange={setSelectedDate}
            mutatingDisabled={mutatingDisabled}
            db={db}
          />
        )}
        {view === 'library' && (
          <LibraryView
            key={`library-${viewKey}`}
            mutatingDisabled={mutatingDisabled}
            db={db}
          />
        )}
        {view === 'history' && (
          <HistoryView
            key={`history-${viewKey}`}
            asOfDate={todayYmd()}
            onStartTraining={() => {
              setSelectedDate(todayYmd())
              setView('today')
            }}
            onOpenDate={(date) => {
              setSelectedDate(date)
              setView('today')
            }}
            db={db}
          />
        )}
      </AppShell>
    </ErrorProvider>
  )
}
