import { useEffect, useMemo, useRef, useState } from 'react'
import { formatYmdLong, shiftYmd, todayYmd } from '../../lib/dates'
import { Icon } from '../Icon'

const WEEKDAY_SHORT = ['一', '二', '三', '四', '五', '六', '日']

function pad2(n: number): string {
  return String(n).padStart(2, '0')
}

function toYmd(year: number, month0: number, day: number): string {
  return `${year}-${pad2(month0 + 1)}-${pad2(day)}`
}

export function DatePickerPopover(props: {
  date: string
  onDateChange: (date: string) => void
  plan?: Record<string, { completed: number; total: number }>
  onMonthChange?: (year: number, month0: number) => void
}) {
  const [open, setOpen] = useState(false)
  const [initY, initM] = props.date.split('-').map(Number)
  const [viewYear, setViewYear] = useState(initY)
  const [viewMonth, setViewMonth] = useState(initM - 1)
  const wrapRef = useRef<HTMLDivElement>(null)
  const triggerRef = useRef<HTMLButtonElement>(null)
  const popoverRef = useRef<HTMLDivElement>(null)
  const pendingFocus = useRef<string | null>(null)
  const today = todayYmd()

  useEffect(() => {
    if (!open) return
    const [y, m] = props.date.split('-').map(Number)
    setViewYear(y)
    setViewMonth(m - 1)
    // Move focus into the dialog on open so keyboard users land inside it.
    const raf = window.requestAnimationFrame(() => {
      const selectedBtn = popoverRef.current?.querySelector<HTMLButtonElement>(
        '.date-popover-day[aria-pressed="true"]',
      )
      const fallbackBtn = popoverRef.current?.querySelector<HTMLButtonElement>(
        '.date-popover-day',
      )
      ;(selectedBtn ?? fallbackBtn)?.focus()
    })
    return () => window.cancelAnimationFrame(raf)
  }, [open, props.date])

  useEffect(() => {
    if (!open) return
    function onPointerDown(e: PointerEvent) {
      if (wrapRef.current && !wrapRef.current.contains(e.target as Node)) {
        setOpen(false)
      }
    }
    function onKeyDown(e: KeyboardEvent) {
      if (e.key === 'Escape') {
        e.stopPropagation()
        setOpen(false)
        triggerRef.current?.focus()
      }
    }
    document.addEventListener('pointerdown', onPointerDown)
    document.addEventListener('keydown', onKeyDown)
    return () => {
      document.removeEventListener('pointerdown', onPointerDown)
      document.removeEventListener('keydown', onKeyDown)
    }
  }, [open])

  const cells = useMemo(() => {
    const firstWeekday = (new Date(viewYear, viewMonth, 1).getDay() + 6) % 7
    const daysInMonth = new Date(viewYear, viewMonth + 1, 0).getDate()
    const list: ({ day: number; ymd: string } | null)[] = []
    for (let i = 0; i < firstWeekday; i++) list.push(null)
    for (let d = 1; d <= daysInMonth; d++) {
      list.push({ day: d, ymd: toYmd(viewYear, viewMonth, d) })
    }
    return list
  }, [viewYear, viewMonth])

  const monthStats = useMemo(() => {
    let trained = 0
    let full = 0
    for (const cell of cells) {
      if (!cell) continue
      const p = props.plan?.[cell.ymd]
      if (p && p.total > 0) {
        trained += 1
        if (p.completed >= p.total) full += 1
      }
    }
    return { trained, full }
  }, [cells, props.plan])

  function shiftMonth(delta: number) {
    const d = new Date(viewYear, viewMonth + delta, 1)
    setViewYear(d.getFullYear())
    setViewMonth(d.getMonth())
    props.onMonthChange?.(d.getFullYear(), d.getMonth())
  }

  function handleGridKeyDown(e: React.KeyboardEvent<HTMLDivElement>) {
    const delta =
      e.key === 'ArrowLeft'
        ? -1
        : e.key === 'ArrowRight'
          ? 1
          : e.key === 'ArrowUp'
            ? -7
            : e.key === 'ArrowDown'
              ? 7
              : 0
    if (!delta) return
    const active = document.activeElement as HTMLElement | null
    const dayStr = active?.dataset.day
    if (!dayStr) return
    e.preventDefault()
    const nextDay = Number(dayStr) + delta
    const target = popoverRef.current?.querySelector<HTMLButtonElement>(
      `[data-day="${nextDay}"]`,
    )
    if (target) {
      target.focus()
      return
    }
    // Off the edge of the month: turn the page and land on the date the arrow
    // points at, so holding a key walks the calendar without losing focus.
    pendingFocus.current = shiftYmd(toYmd(viewYear, viewMonth, Number(dayStr)), delta)
    shiftMonth(delta < 0 ? -1 : 1)
  }

  useEffect(() => {
    const ymd = pendingFocus.current
    if (!ymd) return
    pendingFocus.current = null
    popoverRef.current
      ?.querySelector<HTMLButtonElement>(`[data-day="${Number(ymd.slice(-2))}"]`)
      ?.focus()
  }, [viewYear, viewMonth])

  function selectAndClose(ymd: string) {
    props.onDateChange(ymd)
    setOpen(false)
    triggerRef.current?.focus()
  }

  return (
    <div className="date-popover-wrap" ref={wrapRef}>
      <button
        ref={triggerRef}
        type="button"
        className={`date-trigger${open ? ' is-open' : ''}`}
        aria-haspopup="dialog"
        aria-expanded={open}
        aria-label={`选择训练日期，当前为 ${formatYmdLong(props.date)}`}
        onClick={() => setOpen((v) => !v)}
      >
        <Icon name="calendar" size={15} />
        <span>{formatYmdLong(props.date)}</span>
      </button>

      {open ? (
        <div
          ref={popoverRef}
          className="date-popover"
          role="dialog"
          aria-label="选择训练日期"
        >
          <div className="date-popover-head">
            <button
              type="button"
              className="date-popover-nav"
              aria-label="上个月"
              onClick={() => shiftMonth(-1)}
            >
              <Icon name="chevronLeft" size={15} />
            </button>
            <strong>
              {viewYear} 年 {viewMonth + 1} 月
            </strong>
            <button
              type="button"
              className="date-popover-nav"
              aria-label="下个月"
              onClick={() => shiftMonth(1)}
            >
              <Icon name="chevronRight" size={15} />
            </button>
          </div>
          <div className="date-popover-weekdays" aria-hidden="true">
            {WEEKDAY_SHORT.map((w) => (
              <span key={w}>{w}</span>
            ))}
          </div>
          <div className="date-popover-grid" onKeyDown={handleGridKeyDown}>
            {cells.map((cell, idx) => {
              if (!cell) {
                return <span key={`empty-${idx}`} className="date-popover-empty" />
              }
              const p = props.plan?.[cell.ymd]
              const hasPlan = Boolean(p && p.total > 0)
              const isDone = Boolean(p && p.total > 0 && p.completed >= p.total)
              const selected = cell.ymd === props.date
              const isTodayCell = cell.ymd === today
              return (
                <button
                  key={cell.ymd}
                  type="button"
                  data-day={cell.day}
                  className={`date-popover-day${isTodayCell ? ' is-today' : ''}${hasPlan ? ' has-plan' : ''}${isDone ? ' is-done' : ''}`}
                  aria-pressed={selected}
                  aria-label={formatYmdLong(cell.ymd)}
                  onClick={() => selectAndClose(cell.ymd)}
                >
                  <span>{cell.day}</span>
                </button>
              )
            })}
          </div>
          <div className="date-popover-foot">
            <span className="date-popover-meta">
              {monthStats.trained > 0
                ? `本月 ${monthStats.trained} 天 · ${monthStats.full} 满勤`
                : '本月暂无记录'}
            </span>
            <div className="date-popover-quick">
              <button
                type="button"
                className="date-popover-today"
                onClick={() => selectAndClose(shiftYmd(today, -1))}
              >
                昨天
              </button>
              <button
                type="button"
                className="date-popover-today is-primary"
                onClick={() => selectAndClose(today)}
              >
                今天
              </button>
              <button
                type="button"
                className="date-popover-today"
                onClick={() => selectAndClose(shiftYmd(today, 1))}
              >
                明天
              </button>
            </div>
          </div>
        </div>
      ) : null}
    </div>
  )
}
