import { useState } from 'react'
import type { RecentProgressPoint } from '../../db/stats'
import { formatYmdShort } from '../../lib/dates'
import { formatPercent } from '../../lib/format'

const LEGEND = [
  { key: 'done', label: '已完成' },
  { key: 'plan', label: '已安排 · 未完成' },
  { key: 'zero', label: '已记录 · 0%' },
  { key: 'none', label: '未安排训练' },
] as const

/**
 * Height encodes how much was scheduled, the fill encodes how much was
 * completed. Interactive hover/focus reveals exact counts and completion rate;
 * clicking or activating any day opens that day in the training workbench.
 */
export function RecentProgressChart(props: {
  points: RecentProgressPoint[]
  days?: 7 | 30
  onDaysChange?: (days: 7 | 30) => void
  onSelectDate?: (date: string) => void
}) {
  const [activeDate, setActiveDate] = useState<string | null>(null)
  const days = props.days ?? 7
  const maxPlanned = Math.max(1, ...props.points.map((point) => point.planned))
  const plannedTotal = props.points.reduce((sum, p) => sum + p.planned, 0)
  const completedTotal = props.points.reduce((sum, p) => sum + p.completed, 0)
  const trainedDays = props.points.filter((p) => p.planned > 0).length
  const avgCompleted = trainedDays > 0 ? completedTotal / trainedDays : 0
  const avgPctHeight = Math.min(100, Math.round((avgCompleted / maxPlanned) * 100))

  return (
    <section
      className={`recent-progress${days === 30 ? ' is-dense' : ''}`}
      aria-labelledby="recent-progress-title"
    >
      <div className="recent-progress-header">
        <div>
          <div className="recent-progress-title-row">
            <h2 id="recent-progress-title">近 {days} 天完成量</h2>
            {props.onDaysChange ? (
              <div className="chart-range-toggle" role="group" aria-label="统计周期">
                <button
                  type="button"
                  className={days === 7 ? 'is-active' : ''}
                  aria-pressed={days === 7}
                  onClick={() => props.onDaysChange!(7)}
                >
                  7 天
                </button>
                <button
                  type="button"
                  className={days === 30 ? 'is-active' : ''}
                  aria-pressed={days === 30}
                  onClick={() => props.onDaysChange!(30)}
                >
                  30 天
                </button>
              </div>
            ) : null}
          </div>
          <p className="recent-progress-note">
            柱高表示当天的安排量，实心部分表示完成；点击任意柱条可直达当天。
          </p>
        </div>
        <ul className="recent-progress-legend" aria-label="图表图例">
          {LEGEND.map((item) => (
            <li key={item.key}>
              <span className={`legend-swatch legend-swatch-${item.key}`} aria-hidden="true" />
              {item.label}
            </li>
          ))}
        </ul>
      </div>
      <p className="recent-progress-summary">
        {trainedDays} 天有安排 · 共 {plannedTotal} 项 · 完成 {completedTotal} 项
        {plannedTotal > 0
          ? ` · 完成率 ${formatPercent(completedTotal / plannedTotal)}`
          : ''}
      </p>
      <div className="recent-progress-plot">
        <div className="recent-progress-axis" aria-hidden="true">
          <span>{maxPlanned} 项</span>
          <span>{Math.round(maxPlanned / 2)}</span>
          <span>0</span>
        </div>
        <div className="recent-progress-grid">
          <span className="recent-progress-gridline" aria-hidden="true" />
          <span className="recent-progress-gridline" aria-hidden="true" />
          <span className="recent-progress-gridline" aria-hidden="true" />
          {trainedDays > 0 && avgCompleted > 0 ? (
            <span
              className="recent-progress-avg-line"
              aria-hidden="true"
              style={{ bottom: `${avgPctHeight}%` }}
            >
              <em>均 {avgCompleted.toFixed(1)}</em>
            </span>
          ) : null}
          <div
            className="recent-progress-bars"
            style={{
              gridTemplateColumns: `repeat(${props.points.length}, minmax(0, 1fr))`,
            }}
          >
            {props.points.map((point, index) => {
              const scheduled = point.planned > 0
              const isActive = activeDate === point.date
              const pct =
                scheduled && point.rate != null ? formatPercent(point.rate) : null
              const interactive = Boolean(props.onSelectDate)
              const edgeClass =
                index === 0
                  ? ' is-start'
                  : index === props.points.length - 1
                    ? ' is-end'
                    : ''
              const columnContent = scheduled ? (
                <span
                  className={
                    point.completed === point.planned
                      ? 'recent-progress-stack complete'
                      : 'recent-progress-stack'
                  }
                  style={{
                    height: `${Math.max(6, Math.round((point.planned / maxPlanned) * 100))}%`,
                  }}
                  role="img"
                  title={`${formatYmdShort(point.date)} 计划 ${point.planned} 项 · 完成 ${point.completed} 项`}
                  aria-label={`${formatYmdShort(point.date)} 计划 ${point.planned} 项 · 完成 ${point.completed} 项`}
                >
                  <span
                    className="recent-progress-fill"
                    aria-hidden="true"
                    style={{
                      height: `${Math.round((point.completed / point.planned) * 100)}%`,
                    }}
                  />
                </span>
              ) : (
                <span
                  className="recent-progress-bar empty"
                  style={{ height: '100%' }}
                  role="img"
                  aria-label={`${formatYmdShort(point.date)} 未安排训练`}
                />
              )

              return (
                <div
                  key={point.date}
                  className={`recent-progress-day${isActive ? ' is-active' : ''}${interactive ? ' is-interactive' : ''}`}
                  onMouseEnter={() => setActiveDate(point.date)}
                  onMouseLeave={() => setActiveDate(null)}
                >
                  {isActive ? (
                    <div className={`chart-tooltip${edgeClass}`} role="presentation">
                      <strong>{formatYmdShort(point.date)}</strong>
                      {scheduled ? (
                        <span>
                          完成 {point.completed}/{point.planned} ({pct})
                        </span>
                      ) : (
                        <span>未安排训练</span>
                      )}
                    </div>
                  ) : null}
                  {interactive ? (
                    <button
                      type="button"
                      className="recent-progress-column recent-progress-column-btn"
                      aria-label={
                        scheduled
                          ? `打开 ${formatYmdShort(point.date)} 训练，计划 ${point.planned} 项，完成 ${point.completed} 项`
                          : `打开 ${formatYmdShort(point.date)} 训练，未安排训练`
                      }
                      onFocus={() => setActiveDate(point.date)}
                      onBlur={() => setActiveDate(null)}
                      onClick={() => props.onSelectDate!(point.date)}
                    >
                      {columnContent}
                    </button>
                  ) : (
                    <span className="recent-progress-column">
                      {columnContent}
                    </span>
                  )}
                  <span className="recent-progress-label">
                    {days === 30
                      ? index % 5 === 0 || index === props.points.length - 1
                        ? formatYmdShort(point.date)
                        : ''
                      : formatYmdShort(point.date)}
                  </span>
                </div>
              )
            })}
          </div>
        </div>
      </div>
    </section>
  )
}
