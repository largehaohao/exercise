import { formatYmdLong, shiftYmd, todayYmd } from '../../lib/dates'

/** Monday-first calendar days; date-only values must stay in local time. */
export function WeekDateStrip(props: { date: string; onDateChange: (date: string) => void }) {
  const [year, month, day] = props.date.split('-').map(Number)
  const offset = (new Date(year, month - 1, day).getDay() + 6) % 7
  const start = shiftYmd(props.date, -offset)
  const today = todayYmd()
  return (
    <div className="week-strip" role="group" aria-label="本周训练日期">
      {['一', '二', '三', '四', '五', '六', '日'].map((label, index) => {
        const date = shiftYmd(start, index)
        return (
          <button key={date} type="button"
            className={`week-day${date === today ? ' is-today' : ''}`}
            aria-label={formatYmdLong(date)} aria-pressed={date === props.date}
            onClick={() => props.onDateChange(date)}>
            <span>{date === today ? '今天' : `周${label}`}</span>
            <strong>{Number(date.slice(-2))}</strong>
            <span className="week-day-marker" aria-hidden="true" />
          </button>
        )
      })}
    </div>
  )
}
