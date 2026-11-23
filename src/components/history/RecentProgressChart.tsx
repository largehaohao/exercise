import type { RecentProgressPoint } from '../../db/stats'
import { formatYmdShort } from '../../lib/dates'

const LEGEND = [
  { key: 'done', label: '已完成' },
  { key: 'plan', label: '已安排 · 未完成' },
  { key: 'zero', label: '已记录 · 0%' },
  { key: 'none', label: '未安排训练' },
] as const

/**
 * Height encodes how much was scheduled, the fill encodes how much was
 * completed. A completion-rate-only bar made an 8-item 50% day look the same
 * as a 2-item 50% day, which is not the same training day.
 */
export function RecentProgressChart(props: { points: RecentProgressPoint[] }) {
  const maxPlanned = Math.max(1, ...props.points.map((point) => point.planned))
  const plannedTotal = props.points.reduce((sum, p) => sum + p.planned, 0)
  const completedTotal = props.points.reduce((sum, p) => sum + p.completed, 0)
  const trainedDays = props.points.filter((p) => p.planned > 0).length

  return (
    <section className="recent-progress" aria-labelledby="recent-progress-title">
      <div className="recent-progress-header">
        <div>
          <h2 id="recent-progress-title">近 7 天完成量</h2>
          <p className="recent-progress-note">柱高表示当天的安排量，实心部分表示完成。</p>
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
          <div className="recent-progress-bars">
            {props.points.map((point) => {
              const scheduled = point.planned > 0
              return (
                <div key={point.date} className="recent-progress-day">
                  <span className="recent-progress-column">
                    {scheduled ? (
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
                      /* Days with nothing scheduled read as "no data" at a
                         fraction of the contrast, never as a 0% result. */
                      <span
                        className="recent-progress-bar empty"
                        style={{ height: '100%' }}
                        role="img"
                        aria-label={`${formatYmdShort(point.date)} 未安排训练`}
                      />
                    )}
                  </span>
                  <span className="recent-progress-label">
                    {formatYmdShort(point.date)}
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
