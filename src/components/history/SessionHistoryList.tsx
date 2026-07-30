import type { Session } from '../../db/types'

export type SessionProgressRow = {
  session: Session
  completed: number
  total: number
  rate: number
}

function formatPercent(rate: number): string {
  return `${Math.round(rate * 100)}%`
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
    <ul className="session-history-list">
      {props.rows.map((row) => {
        const date = row.session.date
        const pct = formatPercent(row.rate)
        return (
          <li key={row.session.id ?? date} className="session-history-item">
            <button
              type="button"
              className="session-history-row"
              onClick={() => props.onOpenDate(date)}
              aria-label={`${date} ${row.completed}/${row.total} ${pct}`}
            >
              <span className="session-history-date">{date}</span>
              <span className="session-history-progress">
                {row.completed}/{row.total}
              </span>
              <span className="session-history-rate">{pct}</span>
              <span className="session-history-bar" aria-hidden>
                <span
                  className="session-history-bar-fill"
                  style={{ width: `${Math.round(row.rate * 100)}%` }}
                />
              </span>
            </button>
            <button
              type="button"
              className="danger"
              onClick={() => props.onDelete(row.session.id!, date)}
              aria-label={`删除 ${date}`}
            >
              删除
            </button>
          </li>
        )
      })}
    </ul>
  )
}
