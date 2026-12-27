import type { Session } from '../../db/types'
import { Icon } from '../Icon'
import { formatPercent } from '../../lib/format'
import { formatYmdLong, formatYmdRelative } from '../../lib/dates'

export type SessionProgressRow = {
  session: Session
  completed: number
  total: number
  rate: number
}

function monthKeyOf(ymd: string): string {
  return ymd.slice(0, 7)
}

function formatMonthHeading(monthKey: string): string {
  const [y, m] = monthKey.split('-')
  return `${y}年${Number(m)}月`
}

export function SessionHistoryList(props: {
  rows: SessionProgressRow[]
  onOpenDate: (date: string) => void
  onCopyToToday?: (date: string) => void
  onDelete: (sessionId: number, date: string) => void
}) {
  if (props.rows.length === 0) {
    return <p className="history-empty">暂无训练记录</p>
  }

  const byMonth = new Map<string, SessionProgressRow[]>()
  for (const row of props.rows) {
    const key = monthKeyOf(row.session.date)
    const list = byMonth.get(key)
    if (list) list.push(row)
    else byMonth.set(key, [row])
  }

  return (
    <div className="history-months">
      {[...byMonth.entries()].map(([monthKey, monthRows]) => {
        const monthAvg = Math.round(
          (monthRows.reduce((sum, r) => sum + r.rate, 0) / monthRows.length) *
            100,
        )
        const monthFull = monthRows.filter(
          (r) => r.total > 0 && r.completed >= r.total,
        ).length
        return (
          <section key={monthKey} className="history-month-group">
            <div className="history-month-header">
              <h3>{formatMonthHeading(monthKey)}</h3>
              <span>
                {monthRows.length} 次训练 · 均完成 {monthAvg}%
                {monthFull > 0 ? ` · ${monthFull} 满勤` : ''}
              </span>
            </div>
            <div className="session-history-columns" aria-hidden="true">
              <span>日期</span>
              <span>完成</span>
              <span>完成率</span>
              <span>进度</span>
            </div>
            <ul className="session-history-list">
              {monthRows.map((row) => {
                const date = row.session.date
                const pct = formatPercent(row.rate)
                const isFull = row.total > 0 && row.completed >= row.total
                const rateClass =
                  row.rate >= 0.66 ? 'high' : row.rate >= 0.33 ? 'mid' : 'low'
                return (
                  <li
                    key={row.session.id ?? date}
                    className={`session-history-item${isFull ? ' is-full' : ''}`}
                  >
                    <button
                      type="button"
                      className="session-history-row"
                      onClick={() => props.onOpenDate(date)}
                      aria-label={`${formatYmdLong(date)} ${row.completed}/${row.total} ${pct}`}
                    >
                      <span className="session-history-date">
                        <strong>
                          {formatYmdRelative(date)}
                          {isFull ? (
                            <em className="history-full-badge" aria-hidden="true">
                              满勤
                            </em>
                          ) : null}
                        </strong>
                        <small>{formatYmdLong(date)}</small>
                      </span>
                      <span className="session-history-progress">
                        {row.completed}/{row.total}
                      </span>
                      <span className="session-history-rate">{pct}</span>
                      <span className="session-history-bar" aria-hidden="true">
                        <span
                          className={`session-history-bar-fill ${rateClass}`}
                          style={{ width: `${Math.round(row.rate * 100)}%` }}
                        />
                      </span>
                      <span className="session-history-open" aria-hidden="true">
                        <Icon name="chevronRight" size={16} />
                      </span>
                    </button>
                    {props.onCopyToToday ? (
                      <button
                        type="button"
                        className="icon-button history-copy-btn"
                        onClick={() => props.onCopyToToday?.(date)}
                        aria-label={`复制 ${formatYmdLong(date)} 到今天`}
                        title="复制到今天"
                      >
                        <Icon name="library" size={15} />
                      </button>
                    ) : null}
                    <button
                      type="button"
                      className="icon-button icon-button-danger"
                      onClick={() => props.onDelete(row.session.id!, date)}
                      aria-label={`删除 ${formatYmdLong(date)}`}
                      title="删除"
                    >
                      <Icon name="trash" size={15} />
                    </button>
                  </li>
                )
              })}
            </ul>
          </section>
        )
      })}
    </div>
  )
}
