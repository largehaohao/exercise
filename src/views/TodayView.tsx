import { lazy, Suspense, useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { AnimatedNumber } from '../components/AnimatedNumber'
import { ConfirmDialog } from '../components/ConfirmDialog'
import { Icon } from '../components/Icon'
import { DatePickerPopover } from '../components/today/DatePickerPopover'
import { ExerciseHistoryModal } from '../components/today/ExerciseHistoryModal'
import { RestTimerBar } from '../components/today/RestTimerBar'
import { SortableSessionList } from '../components/today/SortableSessionList'
import { WeekDateStrip, type WeekDayProgress } from '../components/today/WeekDateStrip'
import { getDb, type TrainingDB } from '../db/database'
import type { Session, SessionItem } from '../db/types'
import * as sessionsRepo from '../db/sessionsRepo'
import * as templatesRepo from '../db/templatesRepo'
import { listSessionsWithProgressInRange } from '../db/stats'
import { useMutation, useReportUndo } from '../lib/errors'
import { formatYmdShort, shiftYmd, todayYmd } from '../lib/dates'
import { exportWorkoutPoster } from '../lib/poster'
import type { ThemeMode } from '../lib/theme'

const AddFromLibraryModal = lazy(() =>
  import('../components/today/AddFromLibraryModal').then((m) => ({
    default: m.AddFromLibraryModal,
  })),
)
const CopyTemplateModal = lazy(() =>
  import('../components/today/CopyTemplateModal').then((m) => ({
    default: m.CopyTemplateModal,
  })),
)

/** The two entry points into building a session. They live in the always-visible
 *  toolbar, so an empty day and a populated day offer the same first action. */
function SessionCtas(props: {
  mutatingDisabled: boolean
  onAdd: () => void
  onCopy: () => void
}) {
  return (
    <>
      <button
        type="button"
        className="button-primary"
        disabled={props.mutatingDisabled}
        onClick={props.onAdd}
      >
        <Icon name="plus" size={18} />
        从库添加
      </button>
      <button
        type="button"
        disabled={props.mutatingDisabled}
        onClick={props.onCopy}
      >
        <Icon name="library" size={16} />
        复制/模板
      </button>
    </>
  )
}

function showGdongLink(): boolean {
  if (typeof window === 'undefined') return false
  const host = window.location.hostname
  return host === 'localhost' || host === '127.0.0.1'
}

/** The empty state names the day it is talking about: an empty today invites a
 *  session, an empty future day invites planning, an empty past day invites
 *  going back to today. */
function emptyCopy(date: string) {
  const today = todayYmd()
  if (date === today)
    return {
      title: '开始今天的训练',
      body: '从动作库添加项目，或复用一份模板来快速开始。',
    }
  if (date > today)
    return {
      title: '安排未来的训练',
      body: '提前把动作安排好，训练当天可以直接开始。',
    }
  return {
    title: '这一天没有训练记录',
    body: '补记已经完成的训练，或者回到今天继续。',
  }
}

export function TodayView(props: {
  date: string
  onDateChange: (date: string) => void
  mutatingDisabled: boolean
  dataEpoch?: number
  db?: TrainingDB
  theme?: ThemeMode
}) {
  const db = props.db ?? getDb()
  const [session, setSession] = useState<Session | null>(null)
  const [items, setItems] = useState<SessionItem[]>([])
  /** Until the day has been read, "no items" would be a guess, not a fact. */
  const [loadState, setLoadState] = useState<'loading' | 'ready' | 'failed'>('loading')
  const [addOpen, setAddOpen] = useState(false)
  const [copyOpen, setCopyOpen] = useState(false)
  const [copyInitialTab, setCopyInitialTab] = useState<'copy' | 'apply' | 'save'>('copy')
  const [pendingBatchDelete, setPendingBatchDelete] = useState(false)
  const [selecting, setSelecting] = useState(false)
  const [selectedIds, setSelectedIds] = useState<Set<number>>(new Set())
  const [tick, setTick] = useState(0)
  const [plan, setPlan] = useState<Record<string, WeekDayProgress>>({})
  const [lastNotes, setLastNotes] = useState<Record<number, string>>({})
  const [listFilter, setListFilter] = useState<'all' | 'pending'>('all')
  const [celebrating, setCelebrating] = useState(false)
  const [timerOpen, setTimerOpen] = useState(false)
  const [timerKey, setTimerKey] = useState(0)
  const [focusMode, setFocusMode] = useState(false)
  const [copiedSummary, setCopiedSummary] = useState(false)
  const [historyTarget, setHistoryTarget] = useState<{ exerciseId: number; name: string } | null>(null)
  const celebrateTimerRef = useRef(0)

  const isToday = props.date === todayYmd()
  const refresh = useCallback(() => setTick((t) => t + 1), [])
  const run = useMutation()
  const reportUndo = useReportUndo()

  useEffect(() => {
    let cancelled = false
    ;(async () => {
      try {
        const s = await sessionsRepo.getOrCreateSession(db, props.date)
        const list = await sessionsRepo.listSessionItems(db, s.id!)
        if (!cancelled) {
          setSession(s)
          setItems(list)
          setLoadState('ready')
        }
      } catch {
        if (!cancelled) {
          setSession(null)
          setItems([])
          setLoadState('failed')
        }
      }
    })()
    return () => {
      cancelled = true
    }
  }, [db, props.date, tick, props.dataEpoch])

  useEffect(() => {
    setSelecting(false)
    setSelectedIds(new Set())
    setListFilter('all')
    window.clearTimeout(celebrateTimerRef.current)
    setCelebrating(false)
  }, [props.date])

  useEffect(() => {
    return () => window.clearTimeout(celebrateTimerRef.current)
  }, [])

  useEffect(() => {
    if (typeof document === 'undefined' || timerOpen) return
    const base = isToday ? '今日训练 — 每日训练' : `${formatYmdShort(props.date)} 训练计划 — 每日训练`
    if (items.length === 0) {
      document.title = base
      return
    }
    const done = items.filter((i) => i.completed).length
    document.title =
      done >= items.length ? `✓ ${base}` : `[${done}/${items.length}] ${base}`
  }, [items, isToday, props.date, timerOpen])

  useEffect(() => {
    if (typeof document === 'undefined') return
    if (focusMode) {
      document.documentElement.dataset.focusMode = 'true'
    } else {
      delete document.documentElement.dataset.focusMode
    }
    return () => {
      delete document.documentElement.dataset.focusMode
    }
  }, [focusMode])

  useEffect(() => {
    if (!focusMode) return
    function onKey(event: KeyboardEvent) {
      if (event.key !== 'Escape') return
      if (document.querySelector('[role="dialog"]')) return
      setFocusMode(false)
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [focusMode])

  useEffect(() => {
    const live = new Set(items.map((i) => i.id!))
    setSelectedIds((prev) => {
      let changed = false
      const next = new Set<number>()
      for (const id of prev) {
        if (live.has(id)) next.add(id)
        else changed = true
      }
      return changed ? next : prev
    })
  }, [items])

  // Query only a 90-day window around the active date for the week strip and
  // calendar popover instead of scanning all historical sessions and items.
  useEffect(() => {
    let cancelled = false
    ;(async () => {
      try {
        const rows = await listSessionsWithProgressInRange(
          db,
          shiftYmd(props.date, -45),
          shiftYmd(props.date, 45),
        )
        const next: Record<string, WeekDayProgress> = {}
        for (const row of rows) {
          next[row.session.date] = { completed: row.completed, total: row.total }
        }
        if (!cancelled) setPlan(next)
      } catch {
        if (!cancelled) setPlan({})
      }
    })()
    return () => {
      cancelled = true
    }
  }, [db, tick, props.date, props.dataEpoch])

  // Arrow keys move by a day; R toggles the rest timer and F toggles focus mode.
  // Fields and open dialogs keep their own keyboard handling.
  useEffect(() => {
    function onKeyDown(event: KeyboardEvent) {
      if (event.defaultPrevented) return
      if (event.altKey || event.ctrlKey || event.metaKey) return
      const target = event.target
      if (!(target instanceof HTMLElement)) return
      // An open dialog owns the keyboard, whether or not focus is inside it.
      if (document.querySelector('[role="dialog"]')) return
      if (
        target.matches('input, textarea, select, [contenteditable="true"]')
      )
        return

      if (event.key === 'ArrowLeft' || event.key === 'ArrowRight') {
        event.preventDefault()
        props.onDateChange(
          shiftYmd(props.date, event.key === 'ArrowLeft' ? -1 : 1),
        )
      } else if (!props.mutatingDisabled && event.key.toLowerCase() === 'a') {
        event.preventDefault()
        setAddOpen(true)
      } else if (!props.mutatingDisabled && event.key.toLowerCase() === 'c') {
        event.preventDefault()
        setCopyInitialTab('copy')
        setCopyOpen(true)
      } else if (items.length > 0 && event.key.toLowerCase() === 'r') {
        event.preventDefault()
        setTimerOpen((v) => !v)
      } else if (items.length > 0 && event.key.toLowerCase() === 'f') {
        event.preventDefault()
        setFocusMode((v) => !v)
      }
    }
    window.addEventListener('keydown', onKeyDown)
    return () => window.removeEventListener('keydown', onKeyDown)
  }, [props.date, props.mutatingDisabled, items.length])

  const progress = sessionsRepo.getSessionProgress(items)
  const pct = progress.total
    ? Math.round((progress.completed / progress.total) * 100)
    : 0
  const allDone = progress.total > 0 && progress.completed === progress.total

  const groupProgress = useMemo(() => {
    const categories = new Set(
      items.map((item) => item.categoryName || '未分组'),
    )
    const keyOf = (item: SessionItem) =>
      categories.size > 1
        ? item.categoryName || '未分组'
        : item.groupLabel || item.categoryName || '未分组'
    const map = new Map<string, { completed: number; total: number }>()
    for (const item of items) {
      const key = keyOf(item)
      const entry = map.get(key) ?? { completed: 0, total: 0 }
      entry.total += 1
      if (item.completed) entry.completed += 1
      map.set(key, entry)
    }
    return [...map.entries()]
  }, [items])
  // Keyed by content: checking an item off replaces `items`, but must not
  // re-run the note lookup or reset an open dialog.
  const exerciseIdKey = items.flatMap((i) => i.exerciseId ?? []).join(',')
  const existingExerciseIds = useMemo(
    () => (exerciseIdKey ? exerciseIdKey.split(',').map(Number) : []),
    [exerciseIdKey],
  )

  useEffect(() => {
    if (existingExerciseIds.length === 0) {
      setLastNotes({})
      return
    }
    let cancelled = false
    void sessionsRepo
      .getLatestNotesByExercise(db, existingExerciseIds, props.date)
      .then((notes) => {
        if (!cancelled) setLastNotes(notes)
      })
      .catch(() => {
        if (!cancelled) setLastNotes({})
      })
    return () => {
      cancelled = true
    }
  }, [db, props.date, existingExerciseIds])

  const handleCalendarMonthChange = useCallback(
    (year: number, month0: number) => {
      const start = `${year}-${String(month0 + 1).padStart(2, '0')}-01`
      const end = shiftYmd(start, 35)
      void listSessionsWithProgressInRange(db, start, end)
        .then((rows) => {
          setPlan((prev) => {
            const next = { ...prev }
            for (const row of rows) {
              next[row.session.date] = {
                completed: row.completed,
                total: row.total,
              }
            }
            return next
          })
        })
        .catch(() => {})
    },
    [db],
  )

  const pendingCount = progress.total - progress.completed
  const visibleItems = useMemo(
    () =>
      listFilter === 'pending'
        ? items.filter((item) => !item.completed)
        : items,
    [items, listFilter],
  )
  const lastSessionDate = useMemo(() => {
    const candidates = Object.entries(plan)
      .filter(([d, p]) => d < props.date && p.total > 0)
      .map(([d]) => d)
      .sort()
    return candidates.length > 0 ? candidates[candidates.length - 1] : null
  }, [plan, props.date])

  async function handleRepeatLastSession() {
    if (!lastSessionDate || props.mutatingDisabled) return
    const res = await run(
      () => templatesRepo.copySessionToDate(db, lastSessionDate, props.date, 'append'),
      '复用上次训练',
      ({ added }) => `已从 ${formatYmdShort(lastSessionDate)} 复制 ${added} 个动作`,
    )
    if (res.ok) refresh()
  }

  async function handleCopyTextLog() {
    const lines = [
      `${props.date} 训练完成 (${progress.completed}/${progress.total})`,
      ...items.map((item) =>
        item.note ? `✓ ${item.name} · ${item.note}` : `✓ ${item.name}`,
      ),
    ]
    const res = await run(async () => {
      try {
        await navigator.clipboard.writeText(lines.join('\n'))
      } catch {
        throw new Error('浏览器未允许访问剪贴板')
      }
    }, '复制')
    if (!res.ok) return
    setCopiedSummary(true)
    window.setTimeout(() => setCopiedSummary(false), 1800)
  }

  async function handleToggle(item: SessionItem, completed: boolean) {
    const id = item.id
    if (id == null || props.mutatingDisabled) return
    const wasAllDone = progress.total > 0 && progress.completed === progress.total
    const willBeAllDone =
      completed &&
      progress.total > 0 &&
      progress.completed + 1 >= progress.total

    // Optimistic update so checking off feels instantaneous.
    setItems((prev) =>
      prev.map((row) => (row.id === id ? { ...row, completed } : row)),
    )
    setPlan((prev) => {
      const cur = prev[props.date]
      if (!cur) return prev
      return {
        ...prev,
        [props.date]: {
          completed: Math.max(
            0,
            Math.min(cur.total, cur.completed + (completed ? 1 : -1)),
          ),
          total: cur.total,
        },
      }
    })
    if (completed && timerOpen) {
      setTimerKey((k) => k + 1)
    }
    if (!wasAllDone && willBeAllDone) {
      setCelebrating(true)
      window.clearTimeout(celebrateTimerRef.current)
      celebrateTimerRef.current = window.setTimeout(
        () => setCelebrating(false),
        900,
      )
    }

    const res = await run(
      () => sessionsRepo.setItemCompleted(db, id, completed),
      '更新完成状态',
    )
    if (!res.ok) {
      // Surgical rollback for this item only so concurrent toggles survive.
      setItems((prev) =>
        prev.map((row) =>
          row.id === id ? { ...row, completed: !completed } : row,
        ),
      )
      setPlan((prev) => {
        const cur = prev[props.date]
        if (!cur) return prev
        return {
          ...prev,
          [props.date]: {
            completed: Math.max(
              0,
              Math.min(cur.total, cur.completed + (completed ? -1 : 1)),
            ),
            total: cur.total,
          },
        }
      })
    }
  }

  async function handleNoteChange(item: SessionItem, note: string) {
    const id = item.id
    if (id == null || props.mutatingDisabled) return
    const res = await run(
      () => sessionsRepo.setItemNote(db, id, note),
      '保存备注',
    )
    if (!res.ok) throw new Error('保存备注失败')
    const normalized = note.trim() ? note.trim() : undefined
    setItems((prev) =>
      prev.map((row) => (row.id === id ? { ...row, note: normalized } : row)),
    )
  }

  async function handleReorder(orderedIds: number[]) {
    const id = session?.id
    if (!id || props.mutatingDisabled) return
    const res = await run(
      () => sessionsRepo.reorderItems(db, id, orderedIds),
      '调整顺序',
    )
    if (!res.ok) return
    refresh()
  }

  function handleToggleSelect(itemId: number, selected: boolean) {
    setSelectedIds((prev) => {
      const next = new Set(prev)
      if (selected) next.add(itemId)
      else next.delete(itemId)
      return next
    })
  }

  function handleToggleSelectCategory(categoryName: string, selected: boolean) {
    const catIds = items
      .filter((i) => i.categoryName === categoryName)
      .map((i) => i.id!)
    setSelectedIds((prev) => {
      const next = new Set(prev)
      for (const id of catIds) {
        if (selected) next.add(id)
        else next.delete(id)
      }
      return next
    })
  }

  async function handleDelete(item: SessionItem) {
    const id = item.id
    if (id == null || props.mutatingDisabled) return
    const res = await run(() => sessionsRepo.deleteItem(db, id), '删除动作')
    if (!res.ok) return
    refresh()
    reportUndo(`已删除「${item.name}」`, {
      label: '撤销',
      onAction: () => {
        void run(() => sessionsRepo.restoreItem(db, item), '撤销删除').then(refresh)
      },
    })
  }

  async function confirmBatchDelete() {
    if (!pendingBatchDelete || props.mutatingDisabled || selectedIds.size === 0)
      return
    const res = await run(
      () => sessionsRepo.deleteItems(db, [...selectedIds]),
      '批量删除',
    )
    if (!res.ok) return
    setPendingBatchDelete(false)
    setSelectedIds(new Set())
    setSelecting(false)
    refresh()
  }

  function exitSelecting() {
    setSelecting(false)
    setSelectedIds(new Set())
  }

  return (
    <div className={`today-view${focusMode ? ' is-focus-mode' : ''}${timerOpen ? ' has-rest-timer' : ''}`}>
      {focusMode ? (
        <div className="focus-exit-bar">
          <span>
            专注训练 · {progress.completed}/{progress.total}
          </span>
          <div className="focus-exit-actions">
            <button
              type="button"
              className={timerOpen ? 'is-active' : ''}
              onClick={() => setTimerOpen((v) => !v)}
            >
              <Icon name="timer" size={15} />
              计时
            </button>
            <button type="button" onClick={() => setFocusMode(false)}>
              退出专注
            </button>
          </div>
        </div>
      ) : null}
      <header className="today-header">
        <div className="today-heading">
          <div className="page-title-row">
            <h1>{isToday ? '今日训练' : '训练计划'}</h1>
            {!isToday ? (
              <span className="date-badge">{formatYmdShort(props.date)}</span>
            ) : null}
          </div>
          <p className="page-description page-meta-line">
            <span>{props.date.replace(/-/g, ' / ')}</span>
            <span aria-hidden="true">·</span>
            <span>
              {progress.total === 0
                ? loadState === 'ready' ? '待安排训练' : ''
                : allDone
                  ? `${progress.total} 项已全部完成`
                  : `计划 ${progress.total} 项 · 剩余 ${pendingCount} 项`}
            </span>
          </p>
        </div>
        <div
          className={`today-progress-card${allDone ? ' is-complete' : ''}${celebrating ? ' is-celebrating' : ''}`}
        >
          <div className="progress-ring" aria-hidden="true">
            <svg viewBox="0 0 100 100">
              <circle className="ring-track" cx="50" cy="50" r="42" />
              <circle
                className="ring-value"
                cx="50"
                cy="50"
                r="42"
                pathLength="100"
                strokeDasharray={`${progress.total ? (progress.completed / progress.total) * 100 : 0} 100`}
              />
            </svg>
            <span>
              <AnimatedNumber value={pct} />
              <small>%</small>
            </span>
          </div>
          <div className="progress-copy">
            <span className="today-progress-label">完成进度</span>
            <strong>
              已完成 <AnimatedNumber value={progress.completed} durationMs={220} /> /{' '}
              {progress.total}
            </strong>
            <div
              className="today-progress-groups"
              role="progressbar"
              aria-valuemin={0}
              aria-valuemax={Math.max(progress.total, 1)}
              aria-valuenow={progress.completed}
              aria-label={`${isToday ? '今日' : formatYmdShort(props.date)}完成进度`}
            >
              {groupProgress.map(([name, group]) => (
                <span
                  key={name}
                  aria-hidden="true"
                  className={
                    group.total > 0 && group.completed === group.total
                      ? 'today-progress-seg complete'
                      : 'today-progress-seg'
                  }
                  style={{
                    flexGrow: group.total,
                    flexBasis: 0,
                    ['--seg' as string]: `${Math.round(
                      (group.completed / group.total) * 100,
                    )}%`,
                  }}
                  title={`${name} 完成 ${group.completed} / ${group.total}`}
                />
              ))}
            </div>
            {groupProgress.length > 0 ? (
              <ul className="today-progress-legend" aria-label="进度分段说明">
                {groupProgress.map(([name, group]) => (
                  <li key={name}>
                    <span
                      className={
                        group.completed === group.total
                          ? 'legend-dot is-done'
                          : 'legend-dot'
                      }
                      aria-hidden="true"
                    />
                    <span className="legend-name">{name}</span>
                    <b>
                      {group.completed}/{group.total}
                    </b>
                  </li>
                ))}
              </ul>
            ) : null}
            <div className="today-progress-footer">
              <span className="today-progress-hint">
                {progress.total === 0
                  ? '还没有安排动作'
                  : allDone
                    ? `${isToday ? '今天' : '这一天'}的计划已完成`
                    : `还剩 ${progress.total - progress.completed} 项`}
              </span>
              {allDone ? (
                <div className="poster-actions">
                  <button
                    type="button"
                    className="poster-save-tpl-btn"
                    onClick={() => void handleCopyTextLog()}
                  >
                    {copiedSummary ? '已复制' : '复制文字'}
                  </button>
                  <button
                    type="button"
                    className="poster-save-tpl-btn"
                    disabled={props.mutatingDisabled}
                    onClick={() => {
                      setCopyInitialTab('save')
                      setCopyOpen(true)
                    }}
                  >
                    存为模板
                  </button>
                  <button
                    type="button"
                    className="poster-share-btn"
                    onClick={() =>
                      void run(
                        () =>
                          exportWorkoutPoster({
                            date: props.date,
                            items,
                            theme: props.theme ?? 'dark',
                          }),
                        '导出战报',
                      )
                    }
                  >
                    <Icon name="share" size={14} />
                    导出战报
                  </button>
                </div>
              ) : null}
            </div>
          </div>
        </div>
      </header>

      <div className="today-toolbar">
        <div className="today-date-control">
          <div className="date-navigator">
            <button
              type="button"
              className="date-step"
              aria-label="前一天"
              onClick={() => props.onDateChange(shiftYmd(props.date, -1))}
            >
              <Icon name="chevronLeft" size={18} />
            </button>
            <DatePickerPopover
              date={props.date}
              onDateChange={props.onDateChange}
              plan={plan}
              onMonthChange={handleCalendarMonthChange}
            />
            <button
              type="button"
              className="date-step"
              aria-label="后一天"
              onClick={() => props.onDateChange(shiftYmd(props.date, 1))}
            >
              <Icon name="chevronRight" size={18} />
            </button>
            {!isToday ? (
              <button
                type="button"
                className="date-step today-return"
                onClick={() => props.onDateChange(todayYmd())}
              >
                回到今天
              </button>
            ) : null}
            <span className="date-hint" aria-hidden="true">
              <kbd>←</kbd>
              <kbd>→</kbd>
            </span>
          </div>
        </div>
        <div className="today-actions">
          <SessionCtas
            mutatingDisabled={props.mutatingDisabled}
            onAdd={() => setAddOpen(true)}
            onCopy={() => {
              setCopyInitialTab('copy')
              setCopyOpen(true)
            }}
          />
          {items.length > 0 ? (
            selecting ? (
              <>
                <span className="selection-status">
                  已选 {selectedIds.size} 项
                </span>
                <button type="button" onClick={exitSelecting}>
                  取消选择
                </button>
                {selectedIds.size > 0 ? (
                  <button
                    type="button"
                    className="danger"
                    disabled={props.mutatingDisabled}
                    onClick={() => setPendingBatchDelete(true)}
                  >
                    批量删除
                  </button>
                ) : null}
              </>
            ) : (
              <>
                <button
                  type="button"
                  className={timerOpen ? 'today-tool-btn is-active' : 'today-tool-btn'}
                  aria-pressed={timerOpen}
                  onClick={() => setTimerOpen((v) => !v)}
                >
                  <Icon name="timer" size={15} />
                  计时
                </button>
                <button
                  type="button"
                  className={focusMode ? 'today-tool-btn is-active' : 'today-tool-btn'}
                  aria-pressed={focusMode}
                  onClick={() => setFocusMode((v) => !v)}
                >
                  <Icon name="focus" size={15} />
                  专注
                </button>
                <button
                  type="button"
                  disabled={props.mutatingDisabled}
                  onClick={() => setSelecting(true)}
                >
                  选择
                </button>
              </>
            )
          ) : null}
        </div>
      </div>

      <WeekDateStrip
        date={props.date}
        onDateChange={props.onDateChange}
        plan={plan}
      />

      {loadState === 'failed' ? (
        <div className="today-empty today-empty-compact" role="alert">
          <h2>这一天的训练没能读取</h2>
          <p>本机数据库暂时不可用，请重试。</p>
          <button type="button" className="secondary-btn" onClick={refresh}>
            重试
          </button>
        </div>
      ) : items.length === 0 ? (
        loadState === 'loading' ? null : (
        <div className="today-empty">
          <span className="empty-icon" aria-hidden>
            <Icon name="dumbbell" size={28} />
          </span>
          <h2>{emptyCopy(props.date).title}</h2>
          <p>{emptyCopy(props.date).body}</p>
          {lastSessionDate ? (
            <button
              type="button"
              className="button-primary empty-repeat-btn"
              disabled={props.mutatingDisabled}
              onClick={() => void handleRepeatLastSession()}
            >
              <Icon name="library" size={16} />
              重复上次训练（{formatYmdShort(lastSessionDate)}）
            </button>
          ) : null}
          <ol className="empty-steps" aria-label="开始训练的步骤">
            <li>
              <span aria-hidden="true">1</span>
              用上方「从库添加」挑选动作
            </li>
            <li>
              <span aria-hidden="true">2</span>
              或用「复制/模板」复用已有安排
            </li>
            <li>
              <span aria-hidden="true">3</span>
              逐项勾选完成，随手记录备注
            </li>
          </ol>
          <p className="empty-footnote">也可以切换日期，为其他日子提前安排。</p>
        </div>
        )
      ) : (
        <>
          <div className="session-filter-bar" role="group" aria-label="筛选训练条目">
            <button
              type="button"
              className={listFilter === 'all' ? 'filter-pill is-active' : 'filter-pill'}
              aria-pressed={listFilter === 'all'}
              onClick={() => setListFilter('all')}
            >
              全部 <b>{progress.total}</b>
            </button>
            <button
              type="button"
              className={listFilter === 'pending' ? 'filter-pill is-active' : 'filter-pill'}
              aria-pressed={listFilter === 'pending'}
              onClick={() => setListFilter('pending')}
            >
              未完成 <b>{pendingCount}</b>
            </button>
          </div>
          {visibleItems.length === 0 ? (
            <div className="today-empty today-empty-compact">
              <h2>未完成项已清零</h2>
              <p>
                {isToday ? '今天' : formatYmdShort(props.date)}安排的 {progress.total} 项训练已全部完成。
              </p>
              <button
                type="button"
                className="secondary-btn"
                onClick={() => setListFilter('all')}
              >
                查看全部动作
              </button>
            </div>
          ) : (
            <SortableSessionList
              items={visibleItems}
              lastNotes={lastNotes}
              dragDisabled={listFilter === 'pending'}
              mutatingDisabled={props.mutatingDisabled}
              selecting={selecting}
              selectedIds={selectedIds}
              onToggleSelect={handleToggleSelect}
              onToggleSelectCategory={handleToggleSelectCategory}
              onReorder={handleReorder}
              onToggle={handleToggle}
              onNoteChange={handleNoteChange}
              onDelete={handleDelete}
              onViewHistory={(item) => {
                if (item.exerciseId != null) {
                  setHistoryTarget({ exerciseId: item.exerciseId, name: item.name })
                }
              }}
            />
          )}
        </>
      )}

      {showGdongLink() ? (
        <footer className="today-dev-footer">
          <a
            className="toolbar-link toolbar-dev-link"
            href="http://localhost:3000/"
            target="_blank"
            rel="noopener noreferrer"
            title="本地开发工具"
          >
            Gdong
          </a>
        </footer>
      ) : null}

      <RestTimerBar
        open={timerOpen}
        triggerKey={timerKey}
        onClose={() => setTimerOpen(false)}
      />

      {historyTarget ? (
        <ExerciseHistoryModal
          db={db}
          exerciseId={historyTarget.exerciseId}
          exerciseName={historyTarget.name}
          onClose={() => setHistoryTarget(null)}
          onSelectDate={(targetDate) => {
            setHistoryTarget(null)
            props.onDateChange(targetDate)
          }}
        />
      ) : null}

      <ConfirmDialog
        open={pendingBatchDelete}
        title="批量删除"
        message={`删除选中的 ${selectedIds.size} 个动作？`}
        confirmLabel="删除"
        onConfirm={confirmBatchDelete}
        onCancel={() => setPendingBatchDelete(false)}
      />

      {session && addOpen ? (
        <Suspense fallback={null}>
          <AddFromLibraryModal
            open={addOpen}
            onClose={() => setAddOpen(false)}
            onAdded={refresh}
            db={db}
            sessionId={session.id!}
            existingExerciseIds={existingExerciseIds}
            mutatingDisabled={props.mutatingDisabled}
          />
        </Suspense>
      ) : null}

      {session && copyOpen ? (
        <Suspense fallback={null}>
          <CopyTemplateModal
            open={copyOpen}
            onClose={() => setCopyOpen(false)}
            onApplied={refresh}
            db={db}
            date={props.date}
            sessionId={session.id!}
            hasItems={items.length > 0}
            initialTab={copyInitialTab}
            existingExerciseIds={existingExerciseIds}
            mutatingDisabled={props.mutatingDisabled}
          />
        </Suspense>
      ) : null}
    </div>
  )
}
