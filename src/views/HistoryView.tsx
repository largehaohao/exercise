import { useEffect, useState } from 'react'
import { SessionHistoryList } from '../components/history/SessionHistoryList'
import { StatsCards } from '../components/history/StatsCards'
import { getDb, type TrainingDB } from '../db/database'
import {
  aggregateStats,
  listSessionsWithProgress,
} from '../db/stats'

export function HistoryView(props: {
  db?: TrainingDB
  asOfDate: string
  onOpenDate: (date: string) => void
}) {
  const db = props.db ?? getDb()
  const [stats, setStats] = useState({
    avg7: 0,
    avg30: 0,
    trainingDays: 0,
    totalCompleted: 0,
  })
  const [rows, setRows] = useState<
    Awaited<ReturnType<typeof listSessionsWithProgress>>
  >([])

  useEffect(() => {
    let cancelled = false
    ;(async () => {
      try {
        const [nextStats, nextRows] = await Promise.all([
          aggregateStats(db, props.asOfDate),
          listSessionsWithProgress(db),
        ])
        if (cancelled) return
        setStats(nextStats)
        setRows(nextRows)
      } catch {
        if (!cancelled) {
          setStats({
            avg7: 0,
            avg30: 0,
            trainingDays: 0,
            totalCompleted: 0,
          })
          setRows([])
        }
      }
    })()
    return () => {
      cancelled = true
    }
  }, [db, props.asOfDate])

  return (
    <div className="history-view">
      <h1>历史统计</h1>
      <StatsCards stats={stats} />
      <h2 className="history-list-heading">训练记录</h2>
      <SessionHistoryList rows={rows} onOpenDate={props.onOpenDate} />
    </div>
  )
}
