export function todayYmd(d = new Date()): string {
  const y = d.getFullYear()
  const m = String(d.getMonth() + 1).padStart(2, '0')
  const day = String(d.getDate()).padStart(2, '0')
  return `${y}-${m}-${day}`
}

export function isYmd(value: string): boolean {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return false
  const [year, month, day] = value.split('-').map(Number)
  const date = new Date(year, month - 1, day)
  return (
    date.getFullYear() === year &&
    date.getMonth() === month - 1 &&
    date.getDate() === day
  )
}

/** Returns a calendar date offset by `days`, without relying on UTC parsing. */
export function shiftYmd(ymd: string, days: number): string {
  const [year, month, day] = ymd.split('-').map(Number)
  const date = new Date(year, month - 1, day)
  date.setDate(date.getDate() + days)
  return todayYmd(date)
}

export function formatYmdShort(ymd: string): string {
  const [, m, d] = ymd.split('-')
  return `${Number(m)}月${Number(d)}日`
}

const WEEKDAYS = ['日', '一', '二', '三', '四', '五', '六']

/** e.g. "2026年7月31日 周五" — used where a record needs its full date. */
export function formatYmdLong(ymd: string): string {
  const [y, m, d] = ymd.split('-').map(Number)
  const weekday = WEEKDAYS[new Date(y, m - 1, d).getDay()]
  return `${y}年${m}月${d}日 周${weekday}`
}

/** Relative label for recent dates, falling back to a short absolute date. */
export function formatYmdRelative(ymd: string, today = todayYmd()): string {
  if (ymd === today) return '今天'
  if (ymd === shiftYmd(today, -1)) return '昨天'
  if (ymd === shiftYmd(today, -2)) return '前天'
  return formatYmdShort(ymd)
}
