export type AggregateStats = {
  avg7: number
  avg30: number
  trainingDays: number
  totalCompleted: number
}

function formatPercent(rate: number): string {
  return `${Math.round(rate * 100)}%`
}

export function StatsCards(props: { stats: AggregateStats }) {
  const { stats } = props
  return (
    <div className="stats-cards">
      <div className="stats-card stats-card-highlight">
        <span className="stats-card-icon" aria-hidden>↗</span>
        <div className="stats-card-label">近7日平均完成率</div>
        <div className="stats-card-value">{formatPercent(stats.avg7)}</div>
      </div>
      <div className="stats-card">
        <span className="stats-card-icon" aria-hidden>◴</span>
        <div className="stats-card-label">近30日平均完成率</div>
        <div className="stats-card-value">{formatPercent(stats.avg30)}</div>
      </div>
      <div className="stats-card">
        <span className="stats-card-icon" aria-hidden>✓</span>
        <div className="stats-card-label">训练天数</div>
        <div className="stats-card-value">{stats.trainingDays}</div>
      </div>
      <div className="stats-card">
        <span className="stats-card-icon" aria-hidden>✦</span>
        <div className="stats-card-label">完成项总数</div>
        <div className="stats-card-value">{stats.totalCompleted}</div>
      </div>
    </div>
  )
}
