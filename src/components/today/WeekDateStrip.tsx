import type { KeyboardEvent } from 'react'
import { formatYmdLong, formatYmdShort, shiftYmd, todayYmd } from '../../lib/dates'
import { Icon } from '../Icon'

export type WeekDayProgress = { completed: number; total: number }

const WEEKDAYS = ['一', '二', '三', '四', '五', '六', '日']

function planState(progress?: WeekDayProgress) {
  if (!progress || progress.total === 0) return 'none'
  if (progress.completed === 0) return 'zero'
  if (progress.completed >= progress.total) return 'done'
  return 'partial'
}

/**
 * Monday-first calendar days; date-only values stay in local time.
 *
 * The dot is a training readout, not a decoration: solid means every scheduled
 * item is done, a ring shows the completion share, an outlined dot means the day
 * has a plan with nothing completed yet, and no dot means nothing was scheduled.
 */
export function WeekDateStrip(props: {
  date: string
  onDateChange: (date: string) => void
  plan?: Record<string, WeekDayProgress>
}) {
  const [year, month, day] = props.date.split('-').map(Number)
  const offset = (new Date(year, month - 1, day).getDay() + 6) % 7
  const start = shiftYmd(props.date, -offset)
  const today = todayYmd()
  const dates = WEEKDAYS.map((_, index) => shiftYmd(start, index))
  const weekTrained = dates.filter((d) => (props.plan?.[d]?.total ?? 0) > 0).length
  const weekFull = dates.filter((d) => {
    const p = props.plan?.[d]
    return Boolean(p && p.total > 0 && p.completed >= p.total)
  }).length

  function onKeyDown(event: KeyboardEvent<HTMLDivElement>) {
    const keys = ['ArrowLeft', 'ArrowRight', 'Home', 'End']
    if (!keys.includes(event.key)) return
    event.preventDefault()
    const current = dates.indexOf(props.date)
    if (current < 0) return
    const next =
      event.key === 'ArrowLeft'
        ? Math.max(0, current - 1)
        : event.key === 'ArrowRight'
          ? Math.min(dates.length - 1, current + 1)
          : event.key === 'Home'
            ? 0
            : dates.length - 1
    if (next === current) return
    props.onDateChange(dates[next])
    // Focus follows the selection, so arrow keys read as movement, not a jump.
    event.currentTarget
      .querySelector<HTMLButtonElement>(`[data-ymd="${dates[next]}"]`)
      ?.focus()
  }

  return (
    <section className="week-block" aria-label="本周概览">
      <div className="week-block-head">
        <div className="week-block-nav">
          <h2 className="week-block-title">
            本周
            <span className="week-range">
              {formatYmdShort(dates[0])} – {formatYmdShort(dates[6])}
            </span>
            {weekTrained > 0 ? (
              <span className="week-summary-pill">
                {weekTrained} 天{weekFull > 0 ? ` · ${weekFull} 满勤` : ''}
              </span>
            ) : null}
          </h2>
          <div className="week-step-group">
            {!dates.includes(today) ? (
              <button
                type="button"
                className="week-this-btn"
                onClick={() => props.onDateChange(today)}
              >
                回本周
              </button>
            ) : null}
            <button
              type="button"
              className="week-step-btn"
              aria-label="上一周"
              title="上一周"
              onClick={() => props.onDateChange(shiftYmd(props.date, -7))}
            >
              <Icon name="chevronLeft" size={14} />
            </button>
            <button
              type="button"
              className="week-step-btn"
              aria-label="下一周"
              title="下一周"
              onClick={() => props.onDateChange(shiftYmd(props.date, 7))}
            >
              <Icon name="chevronRight" size={14} />
            </button>
          </div>
        </div>
        <ul className="week-legend" aria-label="每日状态图例">
          <li><span className="week-legend-dot is-done" aria-hidden="true" />全部完成</li>
          <li><span className="week-legend-dot is-partial" aria-hidden="true" />部分完成</li>
          <li><span className="week-legend-dot is-zero" aria-hidden="true" />未开始</li>
          <li><span className="week-legend-dot is-none" aria-hidden="true" />未安排</li>
        </ul>
      </div>
      <div
        className="week-strip"
        role="group"
        aria-label="本周训练日期"
        onKeyDown={onKeyDown}
      >
        {WEEKDAYS.map((label, index) => {
          const date = dates[index]
          const progress = props.plan?.[date]
          const state = planState(progress)
          const selected = date === props.date
          // A recorded day with zero scheduled items would otherwise produce
          // NaN% in the conic gradient used by the partial marker.
          const pct =
            progress && progress.total > 0
              ? Math.round((progress.completed / progress.total) * 100)
              : 0
          const label_suffix =
            progress == null
              ? ''
              : progress.total === 0
                ? ' · 未安排'
                : ` · 完成 ${progress.completed} / ${progress.total}`
          return (
            <button
              key={date}
              type="button"
              data-ymd={date}
              className={`week-day${date === today ? ' is-today' : ''} plan-${state}`}
              style={{ ['--plan' as string]: `${pct}%` }}
              aria-label={`${formatYmdLong(date)}${label_suffix}`}
              aria-pressed={selected}
              onClick={() => props.onDateChange(date)}
            >
              <span>{date === today ? '今天' : `周${label}`}</span>
              <strong>{Number(date.slice(-2))}</strong>
              <span className="week-day-marker" aria-hidden="true" />
            </button>
          )
        })}
      </div>
    </section>
  )
}
