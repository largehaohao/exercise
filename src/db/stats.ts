import type { TrainingDB } from './database'
import type { Session } from './types'
import { listSessionItems, getSessionProgress } from './sessionsRepo'

function shiftDate(ymd: string, deltaDays: number): string {
  const [y, m, d] = ymd.split('-').map(Number)
  const dt = new Date(y, m - 1, d)
  dt.setDate(dt.getDate() + deltaDays)
  const yy = dt.getFullYear()
  const mm = String(dt.getMonth() + 1).padStart(2, '0')
  const dd = String(dt.getDate()).padStart(2, '0')
  return `${yy}-${mm}-${dd}`
}

export async function listSessionsWithProgress(db: TrainingDB) {
  const sessions = await db.sessions.orderBy('date').reverse().toArray()
  const result: Array<{
    session: Session
    completed: number
    total: number
    rate: number
  }> = []
  for (const session of sessions) {
    const items = await listSessionItems(db, session.id!)
    const { completed, total } = getSessionProgress(items)
    result.push({
      session,
      completed,
      total,
      rate: total === 0 ? 0 : completed / total,
    })
  }
  return result
}

export async function aggregateStats(db: TrainingDB, asOfDate: string) {
  const rows = await listSessionsWithProgress(db)
  const withItems = rows.filter((r) => r.total > 0)
  const inWindow = (days: number) => {
    const start = shiftDate(asOfDate, -(days - 1))
    return withItems.filter(
      (r) => r.session.date >= start && r.session.date <= asOfDate,
    )
  }
  const avg = (list: typeof withItems) =>
    list.length === 0
      ? 0
      : list.reduce((s, r) => s + r.rate, 0) / list.length

  const allCompleted = withItems.reduce((s, r) => s + r.completed, 0)
  return {
    avg7: avg(inWindow(7)),
    avg30: avg(inWindow(30)),
    trainingDays: withItems.length,
    totalCompleted: allCompleted,
  }
}
