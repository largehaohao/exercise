import { describe, it, expect } from 'vitest'
import {
  formatYmdLong,
  formatYmdRelative,
  isYmd,
  shiftYmd,
  todayYmd,
} from './dates'

describe('todayYmd', () => {
  it('returns YYYY-MM-DD', () => {
    expect(todayYmd()).toMatch(/^\d{4}-\d{2}-\d{2}$/)
  })
})

describe('isYmd', () => {
  it('accepts calendar dates and rejects empty or impossible values', () => {
    expect(isYmd('2026-08-17')).toBe(true)
    expect(isYmd('')).toBe(false)
    expect(isYmd('2026-13-01')).toBe(false)
    expect(isYmd('not-a-date')).toBe(false)
  })
})

describe('shiftYmd', () => {
  it('moves across month and year boundaries', () => {
    expect(shiftYmd('2026-01-01', -1)).toBe('2025-12-31')
    expect(shiftYmd('2026-12-31', 1)).toBe('2027-01-01')
  })
})

describe('formatYmdLong', () => {
  it('includes the weekday', () => {
    expect(formatYmdLong('2026-07-28')).toBe('2026年7月28日 周二')
    expect(formatYmdLong('2026-01-01')).toBe('2026年1月1日 周四')
  })
})

describe('formatYmdRelative', () => {
  const today = '2026-07-31'

  it('labels the last three days relatively', () => {
    expect(formatYmdRelative(today, today)).toBe('今天')
    expect(formatYmdRelative('2026-07-30', today)).toBe('昨天')
    expect(formatYmdRelative('2026-07-29', today)).toBe('前天')
  })

  it('falls back to a short absolute date', () => {
    expect(formatYmdRelative('2026-07-20', today)).toBe('7月20日')
  })
})
