import { useEffect, useState } from 'react'
import { AppShell, type ViewId } from './components/AppShell'
import { ensureDbReady, getDb } from './db/database'
import { ErrorProvider } from './lib/errors'
import { dbUnavailableMessage } from './lib/dbStatus'
import { todayYmd } from './lib/dates'
import { HistoryView } from './views/HistoryView'
import { LibraryView } from './views/LibraryView'
import { TodayView } from './views/TodayView'

export default function App() {
  const [view, setView] = useState<ViewId>('today')
  const [selectedDate, setSelectedDate] = useState(todayYmd)
  const [ready, setReady] = useState(false)
  const [dbError, setDbError] = useState<string | undefined>()
  const mutatingDisabled = Boolean(dbError)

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
    return () => {
      cancelled = true
    }
  }, [])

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
      >
        {view === 'today' && (
          <TodayView
            date={selectedDate}
            onDateChange={setSelectedDate}
            mutatingDisabled={mutatingDisabled}
          />
        )}
        {view === 'library' && (
          <LibraryView mutatingDisabled={mutatingDisabled} />
        )}
        {view === 'history' && (
          <HistoryView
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
    </ErrorProvider>
  )
}
