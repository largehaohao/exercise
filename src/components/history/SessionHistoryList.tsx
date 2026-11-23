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

export function SessionHistoryList(props: {
  rows: SessionProgressRow[]
  onOpenDate: (date: string) => void
  onDelete: (sessionId: number, date: string) => void
}) {
  if (props.rows.length === 0) {
    return <p className="history-empty">暂无训练记录</p>
  }

  return (
    <>
      <div className="session-history-columns" aria-hidden="true">
        <span>日期</span>
        <span>完成</span>
        <span>完成率</span>
        <span>进度</span>
      </div>
      <ul className="session-history-list">
      {props.rows.map((row) => {
        const date = row.session.date
        const pct = formatPercent(row.rate)
        const rateClass =
          row.rate >= 0.66 ? 'high' : row.rate >= 0.33 ? 'mid' : 'low'
        return (
          <li key={row.session.id ?? date} className="session-history-item">
            <button
              type="button"
              className="session-history-row"
              onClick={() => props.onOpenDate(date)}
              aria-label={`${formatYmdLong(date)} ${row.completed}/${row.total} ${pct}`}
            >
              <span className="session-history-date">
                <strong>{formatYmdRelative(date)}</strong>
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
    </>
  )
}
