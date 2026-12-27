import type { TrainingDB } from './database'
import { shiftYmd } from '../lib/dates'
import type { Session, SessionItem } from './types'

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

export async function listSessionsWithProgress(
  db: TrainingDB,
): Promise<SessionProgressRow[]> {
  const [sessions, items] = await Promise.all([
    db.sessions.orderBy('date').reverse().toArray(),
    db.sessionItems.toArray(),
  ])
  return buildProgressRows(sessions, items)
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
  if (sessions.length === 0) return []
  const items = await db.sessionItems
    .where('sessionId')
    .anyOf(sessions.map((s) => s.id!))
    .toArray()
  return buildProgressRows(sessions, items)
}

function buildProgressRows(
  sessions: Session[],
  items: SessionItem[],
): SessionProgressRow[] {
  const counts = new Map<number, { completed: number; total: number }>()
  for (const item of items) {
    let count = counts.get(item.sessionId)
    if (!count) {
      count = { completed: 0, total: 0 }
      counts.set(item.sessionId, count)
    }
    count.total++
    if (item.completed) count.completed++
  }

  return sessions.flatMap((session) => {
    const count = counts.get(session.id!)
    return count
      ? [{ session, ...count, rate: count.completed / count.total }]
      : []
  })
}

export function aggregateStatsFromRows(
  rows: SessionProgressRow[],
  asOfDate: string,
) {
  const withItems = rows.filter((r) => r.total > 0)
  const inWindow = (days: number) => {
    const start = shiftYmd(asOfDate, -(days - 1))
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
    // A plan laid out for a future day is not a day trained yet.
    trainingDays: withItems.filter((r) => r.session.date <= asOfDate).length,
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
    const date = shiftYmd(asOfDate, index - days + 1)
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
