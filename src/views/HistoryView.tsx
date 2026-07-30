import { useCallback, useEffect, useState } from 'react'
import { ConfirmDialog } from '../components/ConfirmDialog'
import { SessionHistoryList } from '../components/history/SessionHistoryList'
import { StatsCards } from '../components/history/StatsCards'
import { getDb, type TrainingDB } from '../db/database'
import {
  aggregateStats,
  listSessionsWithProgress,
} from '../db/stats'
import * as sessionsRepo from '../db/sessionsRepo'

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
  const [pendingDelete, setPendingDelete] = useState<{
    id: number
    date: string
  } | null>(null)
  const [tick, setTick] = useState(0)

  const refresh = useCallback(() => setTick((t) => t + 1), [])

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
  }, [db, props.asOfDate, tick])

  async function confirmDelete() {
    if (pendingDelete == null) return
    await sessionsRepo.deleteSession(db, pendingDelete.id)
    setPendingDelete(null)
    refresh()
  }

  return (
    <div className="history-view">
      <header className="page-header">
        <div>
          <p className="eyebrow">TRAINING INSIGHTS</p>
          <h1>历史统计</h1>
          <p className="page-description">
            回看你的训练节奏，了解每一份坚持带来的积累。
          </p>
        </div>
        <div className="page-summary">
          <strong>{stats.trainingDays}</strong>
          <span>个训练日</span>
        </div>
      </header>
      <StatsCards stats={stats} />
      <div className="history-section-header">
        <h2 className="history-list-heading">训练记录</h2>
        <span>{rows.length} 条记录</span>
      </div>
      <SessionHistoryList
        rows={rows}
        onOpenDate={props.onOpenDate}
        onDelete={(id, date) => setPendingDelete({ id, date })}
      />

      <ConfirmDialog
        open={pendingDelete != null}
        title="删除训练记录"
        message={`删除 ${pendingDelete?.date ?? ''} 的训练记录？此操作不可恢复。`}
        confirmLabel="删除"
        onConfirm={confirmDelete}
        onCancel={() => setPendingDelete(null)}
      />
    </div>
  )
}
