import { describe, it, expect } from 'vitest'
import { todayYmd } from './dates'

describe('todayYmd', () => {
  it('returns YYYY-MM-DD', () => {
    expect(todayYmd()).toMatch(/^\d{4}-\d{2}-\d{2}$/)
  })
})
