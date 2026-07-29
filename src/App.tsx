import { useEffect, useState } from 'react'
import { AppShell, type ViewId } from './components/AppShell'
import { ensureDbReady, getDb } from './db/database'
import { dbUnavailableMessage } from './lib/dbStatus'
import { todayYmd } from './lib/dates'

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
    <AppShell view={view} onNavigate={setView} banner={dbError}>
      {view === 'today' && (
        <div>
          <h1>今日训练</h1>
          <p data-testid="selected-date">{selectedDate}</p>
          {/* TodayView wired in Task 9 */}
        </div>
      )}
      {view === 'library' && <h1>动作库</h1>}
      {view === 'history' && <h1>历史统计</h1>}
      {/* keep selectedDate / setSelectedDate / mutatingDisabled for later tasks */}
      <span hidden>{String(mutatingDisabled)}{setSelectedDate.name}</span>
    </AppShell>
  )
}
