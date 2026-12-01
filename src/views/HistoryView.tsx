import { useCallback, useEffect, useState } from 'react'
import { ConfirmDialog } from '../components/ConfirmDialog'
import { Icon } from '../components/Icon'
import { SessionHistoryList } from '../components/history/SessionHistoryList'
import { StatsCards } from '../components/history/StatsCards'
import { RecentProgressChart } from '../components/history/RecentProgressChart'
import { TrainingHeatmap } from '../components/history/TrainingHeatmap'
import { getDb, type TrainingDB } from '../db/database'
import {
  aggregateStatsFromRows,
  listSessionsWithProgress,
  recentProgress,
} from '../db/stats'
import * as sessionsRepo from '../db/sessionsRepo'
import { useMutation } from '../lib/errors'

export function HistoryView(props: {
  db?: TrainingDB
  dataEpoch?: number
  asOfDate: string
  onOpenDate: (date: string) => void
  onStartTraining?: () => void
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
  const [chartDays, setChartDays] = useState<7 | 30>(7)
  const [pendingDelete, setPendingDelete] = useState<{
    id: number
    date: string
  } | null>(null)
  const [tick, setTick] = useState(0)
  const run = useMutation()

  const refresh = useCallback(() => setTick((t) => t + 1), [])

  useEffect(() => {
    let cancelled = false
    ;(async () => {
      try {
        const nextRows = await listSessionsWithProgress(db)
        if (cancelled) return
        setStats(aggregateStatsFromRows(nextRows, props.asOfDate))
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
  }, [db, props.asOfDate, tick, props.dataEpoch])

  async function confirmDelete() {
    if (pendingDelete == null) return
    const res = await run(
      () => sessionsRepo.deleteSession(db, pendingDelete.id),
      '删除训练记录',
    )
    if (!res.ok) return
    setPendingDelete(null)
    refresh()
  }

  return (
    <div className="history-view">
      <header className="page-header">
        <div>
          <h1>历史统计</h1>
          <p className="page-description page-meta-line">
            <span>
              {stats.trainingDays > 0
                ? `共 ${stats.trainingDays} 次训练 · 累计完成 ${stats.totalCompleted} 项`
                : '尚无已完成的训练记录'}
            </span>
          </p>
        </div>
      </header>
      <StatsCards stats={stats} />
      {rows.length === 0 ? (
        <div className="history-empty-card">
          <span className="empty-icon" aria-hidden>
            <Icon name="spark" size={18} />
          </span>
          <h2>暂无训练记录</h2>
          <p>完成今天的第一项训练后，这里会开始记录你的节奏。</p>
          <button
            type="button"
            className="button-primary"
            onClick={props.onStartTraining}
          >
            去今日训练
          </button>
        </div>
      ) : (
        <>
          <RecentProgressChart
            points={recentProgress(rows, props.asOfDate, chartDays)}
            days={chartDays}
            onDaysChange={setChartDays}
            onSelectDate={props.onOpenDate}
          />
          <TrainingHeatmap
            rows={rows}
            asOfDate={props.asOfDate}
            onSelectDate={props.onOpenDate}
          />
          <div className="history-section-header">
            <h2 className="history-list-heading">训练记录</h2>
            <span>{rows.length} 条记录</span>
          </div>
          <SessionHistoryList
            rows={rows}
            onOpenDate={props.onOpenDate}
            onDelete={(id, date) => setPendingDelete({ id, date })}
          />
        </>
      )}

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
