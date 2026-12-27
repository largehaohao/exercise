import { AnimatedNumber } from '../AnimatedNumber'

type AggregateStats = {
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
    label: string
    value: number
    suffix?: string
    hint: string
    highlight?: boolean
  }[] = [
    { label: '7 日完成率', value: avg7Pct, suffix: '%', hint: '近 7 天均值', highlight: true },
    { label: '30 日完成率', value: avg30Pct, suffix: '%', hint: '近 30 天均值' },
    { label: '训练天数', value: stats.trainingDays, hint: '有记录的日子' },
    { label: '完成项总数', value: stats.totalCompleted, hint: '累计完成动作' },
  ]
  return (
    <div className="stats-cards">
      {cards.map((card) => (
        <div
          key={card.label}
          className={card.highlight ? 'stats-card stats-card-highlight' : 'stats-card'}
        >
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
