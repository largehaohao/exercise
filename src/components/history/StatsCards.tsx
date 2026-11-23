export type AggregateStats = {
  avg7: number
  avg30: number
  trainingDays: number
  totalCompleted: number
}

import { formatPercent } from '../../lib/format'
import { Icon, type IconName } from '../Icon'

export function StatsCards(props: { stats: AggregateStats }) {
  const { stats } = props
  const cards: {
    label: string
    value: string
    hint: string
    icon: IconName
    highlight?: boolean
  }[] = [
    { label: '7 日完成率', value: formatPercent(stats.avg7), hint: '近 7 天', icon: 'trend', highlight: true },
    { label: '30 日完成率', value: formatPercent(stats.avg30), hint: '近 30 天', icon: 'clock' },
    { label: '训练天数', value: String(stats.trainingDays), hint: '有记录的日子', icon: 'calendar' },
    { label: '完成项总数', value: String(stats.totalCompleted), hint: '累计完成动作', icon: 'check' },
  ]
  return (
    <div className="stats-cards">
      {cards.map((card) => (
        <div
          key={card.label}
          className={card.highlight ? 'stats-card stats-card-highlight' : 'stats-card'}
        >
          <div className="stats-card-top">
            <span className="stats-card-icon" aria-hidden="true">
              <Icon name={card.icon} size={14} />
            </span>
            <div className="stats-card-label">{card.label}</div>
          </div>
          <div className="stats-card-value">{card.value}</div>
          <div className="stats-card-hint">{card.hint}</div>
        </div>
      ))}
    </div>
  )
}
