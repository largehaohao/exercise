import { useCallback, useEffect, useMemo, useState } from 'react'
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
import * as templatesRepo from '../db/templatesRepo'
import { shiftYmd, todayYmd } from '../lib/dates'
import { downloadBlob } from '../lib/download'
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
  /** Until the history has been read, "no records" would be a guess. */
  const [loadState, setLoadState] = useState<'loading' | 'ready' | 'failed'>('loading')
  const [chartDays, setChartDays] = useState<7 | 30>(7)
  const [statusFilter, setStatusFilter] = useState<'all' | 'full' | 'partial'>('all')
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
        setLoadState('ready')
      } catch {
        if (!cancelled) {
          setStats({
            avg7: 0,
            avg30: 0,
            trainingDays: 0,
            totalCompleted: 0,
          })
          setRows([])
          setLoadState('failed')
        }
      }
    })()
    return () => {
      cancelled = true
    }
  }, [db, props.asOfDate, tick, props.dataEpoch])

  const points = useMemo(
    () => recentProgress(rows, props.asOfDate, chartDays),
    [rows, props.asOfDate, chartDays],
  )

  const { streakDays, bestStreak } = useMemo(() => {
    const activeDates = new Set(
      rows.filter((r) => r.completed > 0).map((r) => r.session.date),
    )
    let cursor = activeDates.has(props.asOfDate)
      ? props.asOfDate
      : shiftYmd(props.asOfDate, -1)
    let current = 0
    while (activeDates.has(cursor)) {
      current += 1
      cursor = shiftYmd(cursor, -1)
    }
    const sorted = [...activeDates].sort()
    let best = 0
    let runLen = 0
    for (let i = 0; i < sorted.length; i++) {
      if (i > 0 && shiftYmd(sorted[i - 1], 1) === sorted[i]) {
        runLen += 1
      } else {
        runLen = 1
      }
      if (runLen > best) best = runLen
    }
    return { streakDays: current, bestStreak: best }
  }, [rows, props.asOfDate])

  const filteredRows = useMemo(() => {
    if (statusFilter === 'full') {
      return rows.filter((r) => r.total > 0 && r.completed >= r.total)
    }
    if (statusFilter === 'partial') {
      return rows.filter((r) => r.total > 0 && r.completed < r.total)
    }
    return rows
  }, [rows, statusFilter])

  function handleExportCsv() {
    if (rows.length === 0) return
    const header = '日期,已完成项,总计划项,完成率'
    const lines = rows.map(
      (r) =>
        `${r.session.date},${r.completed},${r.total},${Math.round(r.rate * 100)}%`,
    )
    const csv = `\uFEFF${[header, ...lines].join('\n')}`
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' })
    downloadBlob(blob, `training-history-${props.asOfDate}.csv`)
  }

  async function handleCopyToToday(sourceDate: string) {
    const target = todayYmd()
    if (sourceDate === target) {
      props.onOpenDate(target)
      return
    }
    const res = await run(
      () => templatesRepo.copySessionToDate(db, sourceDate, target, 'append'),
      '复制到今日训练',
      (v) => (v.added > 0 ? `已复制 ${v.added} 个动作到今日训练` : '今日训练已包含这些动作'),
    )
    if (res.ok) props.onOpenDate(target)
  }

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
      <header className="page-header history-header-row">
        <div>
          <h1>历史统计</h1>
          <p className="page-description page-meta-line">
            <span>
              {stats.trainingDays > 0
                ? `共 ${stats.trainingDays} 次训练 · 累计完成 ${stats.totalCompleted} 项`
                : loadState === 'loading'
                  ? '正在读取训练记录…'
                  : '尚无训练记录'}
            </span>
            {streakDays > 0 ? (
              <span className="history-streak-badge">
                连续 {streakDays} 天
              </span>
            ) : null}
            {bestStreak > streakDays && bestStreak >= 2 ? (
              <span className="history-best-badge">
                最长 {bestStreak} 天
              </span>
            ) : null}
          </p>
        </div>
        {rows.length > 0 ? (
          <button
            type="button"
            className="history-export-btn"
            onClick={handleExportCsv}
          >
            <Icon name="share" size={14} />
            导出 CSV
          </button>
        ) : null}
      </header>
      <StatsCards stats={stats} />
      {loadState === 'loading' ? null : loadState === 'failed' ? (
        <div className="history-empty-card" role="alert">
          <h2>训练记录没能读取</h2>
          <p>本机数据库暂时不可用，请重试。</p>
          <button type="button" className="button-primary" onClick={refresh}>
            重试
          </button>
        </div>
      ) : rows.length === 0 ? (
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
            points={points}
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
            <div className="history-section-title">
              <h2 className="history-list-heading">训练记录</h2>
              <span>{filteredRows.length} 条记录</span>
            </div>
            <div className="history-filter-bar" role="group" aria-label="筛选历史训练记录">
              <button
                type="button"
                className={statusFilter === 'all' ? 'filter-pill is-active' : 'filter-pill'}
                aria-pressed={statusFilter === 'all'}
                onClick={() => setStatusFilter('all')}
              >
                全部
              </button>
              <button
                type="button"
                className={statusFilter === 'full' ? 'filter-pill is-active' : 'filter-pill'}
                aria-pressed={statusFilter === 'full'}
                onClick={() => setStatusFilter('full')}
              >
                100% 完赛
              </button>
              <button
                type="button"
                className={statusFilter === 'partial' ? 'filter-pill is-active' : 'filter-pill'}
                aria-pressed={statusFilter === 'partial'}
                onClick={() => setStatusFilter('partial')}
              >
                未完成
              </button>
            </div>
          </div>
          {filteredRows.length === 0 ? (
            <div className="today-empty today-empty-compact">
              <h2>当前筛选下没有记录</h2>
              <p>切换筛选条件可查看全部 {rows.length} 条历史训练。</p>
              <button
                type="button"
                className="secondary-btn"
                onClick={() => setStatusFilter('all')}
              >
                查看全部记录
              </button>
            </div>
          ) : (
            <SessionHistoryList
              rows={filteredRows}
              onOpenDate={props.onOpenDate}
              onCopyToToday={(date) => void handleCopyToToday(date)}
              onDelete={(id, date) => setPendingDelete({ id, date })}
            />
          )}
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
