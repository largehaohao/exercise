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
  const cards: { label: string; value: string; icon: IconName; highlight?: boolean }[] = [
    { label: '近7日平均完成率', value: formatPercent(stats.avg7), icon: 'trend', highlight: true },
    { label: '近30日平均完成率', value: formatPercent(stats.avg30), icon: 'clock' },
    { label: '训练天数', value: String(stats.trainingDays), icon: 'calendar' },
    { label: '完成项总数', value: String(stats.totalCompleted), icon: 'check' },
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
        </div>
      ))}
    </div>
  )
}
