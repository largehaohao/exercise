import { useMemo, useState } from 'react'
import type { SessionProgressRow } from '../../db/stats'
import { formatYmdShort, shiftYmd } from '../../lib/dates'
import { formatPercent } from '../../lib/format'

const WEEKS = 12
const DAY_LABELS = ['一', '', '三', '', '五', '', '日']

function levelOf(row?: SessionProgressRow): 'none' | 'zero' | 'low' | 'mid' | 'full' {
  if (!row || row.total === 0) return 'none'
  if (row.completed === 0) return 'zero'
  if (row.completed >= row.total) return 'full'
  return row.rate >= 0.5 ? 'mid' : 'low'
}

export function TrainingHeatmap(props: {
  rows: SessionProgressRow[]
  asOfDate: string
  onSelectDate?: (date: string) => void
}) {
  const [hovered, setHovered] = useState<string | null>(null)

  const { columns, monthLabels, activeDays, fullDays } = useMemo(() => {
    const byDate = new Map(props.rows.map((r) => [r.session.date, r]))
    const [y, m, d] = props.asOfDate.split('-').map(Number)
    const endWeekday = (new Date(y, m - 1, d).getDay() + 6) % 7
    const startOffset = -endWeekday - (WEEKS - 1) * 7
    const start = shiftYmd(props.asOfDate, startOffset)

    const cols: { date: string; row?: SessionProgressRow; future: boolean }[][] = []
    const labels: string[] = []
    let lastMonth = ''
    let active = 0
    let full = 0

    for (let w = 0; w < WEEKS; w++) {
      const col: { date: string; row?: SessionProgressRow; future: boolean }[] = []
      for (let dow = 0; dow < 7; dow++) {
        const date = shiftYmd(start, w * 7 + dow)
        const future = date > props.asOfDate
        const row = future ? undefined : byDate.get(date)
        if (row && row.total > 0) {
          active += 1
          if (row.completed >= row.total) full += 1
        }
        col.push({ date, row, future })
      }
      const monthKey = col[0].date.slice(0, 7)
      if (monthKey !== lastMonth) {
        labels.push(`${Number(col[0].date.slice(5, 7))}月`)
        lastMonth = monthKey
      } else {
        labels.push('')
      }
      cols.push(col)
    }
    return { columns: cols, monthLabels: labels, activeDays: active, fullDays: full }
  }, [props.rows, props.asOfDate])

  const hoveredCell = useMemo(() => {
    if (!hovered) return null
    for (const col of columns) {
      for (const cell of col) {
        if (cell.date === hovered) return cell
      }
    }
    return null
  }, [columns, hovered])

  return (
    <section className="training-heatmap" aria-labelledby="heatmap-title">
      <div className="heatmap-header">
        <div>
          <h2 id="heatmap-title">近 12 周训练热力图</h2>
          <p className="heatmap-summary">
            {hoveredCell ? (
              hoveredCell.row ? (
                <>
                  <strong>{formatYmdShort(hoveredCell.date)}</strong> · 完成{' '}
                  {hoveredCell.row.completed}/{hoveredCell.row.total}（
                  {formatPercent(hoveredCell.row.rate)}）
                </>
              ) : (
                <>
                  <strong>{formatYmdShort(hoveredCell.date)}</strong> · 未安排训练
                </>
              )
            ) : (
              <>
                近 84 天共训练 <strong>{activeDays}</strong> 天 · 满勤{' '}
                <strong>{fullDays}</strong> 天
              </>
            )}
          </p>
        </div>
        <div className="heatmap-legend" aria-hidden="true">
          <span>少</span>
          <i className="hm-cell lv-none" />
          <i className="hm-cell lv-low" />
          <i className="hm-cell lv-mid" />
          <i className="hm-cell lv-full" />
          <span>满勤</span>
        </div>
      </div>

      <div className="heatmap-months" aria-hidden="true">
        <span className="heatmap-month-spacer" />
        <div className="heatmap-month-row">
          {monthLabels.map((label, idx) => (
            <span key={idx}>{label}</span>
          ))}
        </div>
      </div>
      <div className="heatmap-body">
        <div className="heatmap-weekdays" aria-hidden="true">
          {DAY_LABELS.map((label, idx) => (
            <span key={idx}>{label}</span>
          ))}
        </div>
        <div className="heatmap-grid" role="grid" aria-label="近 12 周每日训练密度">
          {columns.map((col, wIdx) => (
            <div key={wIdx} className="heatmap-col" role="row">
              {col.map((cell) => {
                const lv = cell.future ? 'future' : levelOf(cell.row)
                const label = cell.row
                  ? `${formatYmdShort(cell.date)} 完成 ${cell.row.completed}/${cell.row.total}`
                  : `${formatYmdShort(cell.date)} 未安排训练`
                return (
                  <button
                    key={cell.date}
                    type="button"
                    disabled={cell.future || !props.onSelectDate}
                    className={`hm-cell lv-${lv}`}
                    aria-label={label}
                    title={label}
                    onMouseEnter={() => setHovered(cell.date)}
                    onMouseLeave={() => setHovered(null)}
                    onFocus={() => setHovered(cell.date)}
                    onBlur={() => setHovered(null)}
                    onClick={() => props.onSelectDate?.(cell.date)}
                  />
                )
              })}
            </div>
          ))}
        </div>
      </div>
    </section>
  )
}
