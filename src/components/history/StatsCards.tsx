import { AnimatedNumber } from '../AnimatedNumber'

export type AggregateStats = {
  avg7: number
  avg30: number
  trainingDays: number
  totalCompleted: number
}

export function StatsCards(props: { stats: AggregateStats }) {
  const { stats } = props
  const avg7Pct = Math.round(stats.avg7 * 100)
  const avg30Pct = Math.round(stats.avg30 * 100)
  const cards: {
    index: string
    tag: string
    label: string
    value: number
    suffix?: string
    hint: string
    highlight?: boolean
  }[] = [
    { index: '01', tag: '7D RATE', label: '7 日完成率', value: avg7Pct, suffix: '%', hint: '近 7 天均值', highlight: true },
    { index: '02', tag: '30D RATE', label: '30 日完成率', value: avg30Pct, suffix: '%', hint: '近 30 天均值' },
    { index: '03', tag: 'SESSIONS', label: '训练天数', value: stats.trainingDays, hint: '有记录的日子' },
    { index: '04', tag: 'COMPLETED', label: '完成项总数', value: stats.totalCompleted, hint: '累计完成动作' },
  ]
  return (
    <div className="stats-cards">
      {cards.map((card) => (
        <div
          key={card.label}
          className={card.highlight ? 'stats-card stats-card-highlight' : 'stats-card'}
        >
          <div className="stats-card-meta" aria-hidden="true">
            <span>{card.index}</span>
            <span>{card.tag}</span>
          </div>
          <div className="stats-card-label">{card.label}</div>
          <div className="stats-card-value">
            <AnimatedNumber value={card.value} />
            {card.suffix ?? ''}
          </div>
          <div className="stats-card-hint">{card.hint}</div>
        </div>
      ))}
    </div>
  )
}
