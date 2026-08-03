import type { RecentProgressPoint } from '../../db/stats'
import { formatPercent } from '../../lib/format'

const GRIDLINES = [100, 50, 0]

export function RecentProgressChart(props: { points: RecentProgressPoint[] }) {
  return (
    <section className="recent-progress" aria-labelledby="recent-progress-title">
      <div className="recent-progress-header">
        <div>
          <p className="panel-kicker">LAST 7 DAYS</p>
          <h2 id="recent-progress-title">近期完成率</h2>
        </div>
        <span>有训练的日期才计入统计</span>
      </div>
      <div className="recent-progress-plot">
        <div className="recent-progress-axis" aria-hidden="true">
          {GRIDLINES.map((value) => (
            <span key={value}>{value}%</span>
          ))}
        </div>
        <div className="recent-progress-grid">
          {GRIDLINES.map((value) => (
            <span
              key={value}
              className="recent-progress-gridline"
              aria-hidden="true"
            />
          ))}
          <div className="recent-progress-bars">
            {props.points.map((point) => {
              const [, month, day] = point.date.split('-')
              const untrained = point.rate == null
              return (
                <div key={point.date} className="recent-progress-day">
                  <span className="recent-progress-column">
                    {/* Untrained days render a full-height hatched track so they
                        read as "no data" rather than as a 0% result. */}
                    <span
                      className={
                        untrained
                          ? 'recent-progress-bar empty'
                          : 'recent-progress-bar'
                      }
                      style={{
                        height: untrained
                          ? '100%'
                          : `${Math.max(2, point.rate! * 100)}%`,
                      }}
                      aria-label={`${Number(month)}月${Number(day)}日 ${
                        untrained ? '未训练' : formatPercent(point.rate!)
                      }`}
                      role="img"
                    />
                  </span>
                  <span className="recent-progress-label">
                    {Number(month)}/{Number(day)}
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
