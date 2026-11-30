import type { TrainingDB } from './database'
import type { Session } from './types'

export type SessionProgressRow = {
  session: Session
  completed: number
  total: number
  rate: number
}

export type RecentProgressPoint = {
  date: string
  rate: number | null
  /** Items scheduled that day, so an 8-item 50% day can be told apart from a
   *  2-item 50% day. Zero means nothing was scheduled. */
  planned: number
  completed: number
}

function shiftDate(ymd: string, deltaDays: number): string {
  const [y, m, d] = ymd.split('-').map(Number)
  const dt = new Date(y, m - 1, d)
  dt.setDate(dt.getDate() + deltaDays)
  const yy = dt.getFullYear()
  const mm = String(dt.getMonth() + 1).padStart(2, '0')
  const dd = String(dt.getDate()).padStart(2, '0')
  return `${yy}-${mm}-${dd}`
}

export async function listSessionsWithProgress(
  db: TrainingDB,
): Promise<SessionProgressRow[]> {
  const sessions = await db.sessions.orderBy('date').reverse().toArray()
  return buildProgressRows(db, sessions)
}

/** Range-scoped progress query using the sessions.date index (avoids full history scans). */
export async function listSessionsWithProgressInRange(
  db: TrainingDB,
  startDate: string,
  endDate: string,
): Promise<SessionProgressRow[]> {
  const sessions = await db.sessions
    .where('date')
    .between(startDate, endDate, true, true)
    .reverse()
    .toArray()
  return buildProgressRows(db, sessions)
}

async function buildProgressRows(
  db: TrainingDB,
  sessions: Session[],
): Promise<SessionProgressRow[]> {
  if (sessions.length === 0) return []

  const items = await db.sessionItems
    .where('sessionId')
    .anyOf(sessions.map((s) => s.id!))
    .toArray()
  const bySession = new Map<number, typeof items>()
  for (const item of items) {
    const list = bySession.get(item.sessionId)
    if (list) list.push(item)
    else bySession.set(item.sessionId, [item])
  }

  const result: SessionProgressRow[] = []
  for (const session of sessions) {
    const sessionItems = bySession.get(session.id!) ?? []
    const completed = sessionItems.filter((i) => i.completed).length
    const total = sessionItems.length
    if (total === 0) continue
    result.push({
      session,
      completed,
      total,
      rate: completed / total,
    })
  }
  return result
}

export function aggregateStatsFromRows(
  rows: SessionProgressRow[],
  asOfDate: string,
) {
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

export function recentProgress(
  rows: SessionProgressRow[],
  asOfDate: string,
  days = 7,
): RecentProgressPoint[] {
  const byDate = new Map(rows.map((row) => [row.session.date, row]))
  return Array.from({ length: days }, (_, index) => {
    const date = shiftDate(asOfDate, index - days + 1)
    const row = byDate.get(date)
    return {
      date,
      rate: row ? row.rate : null,
      planned: row?.total ?? 0,
      completed: row?.completed ?? 0,
    }
  })
}

export async function aggregateStats(db: TrainingDB, asOfDate: string) {
  const rows = await listSessionsWithProgress(db)
  return aggregateStatsFromRows(rows, asOfDate)
}
