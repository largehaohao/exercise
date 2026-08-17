import { describe, it, expect } from 'vitest'
import { shouldHoldAutoSync } from './useAutoSync'

describe('shouldHoldAutoSync', () => {
  it('freezes automatic sync only while a conflict is unresolved', () => {
    expect(shouldHoldAutoSync('conflict')).toBe(true)
    expect(shouldHoldAutoSync('idle')).toBe(false)
    expect(shouldHoldAutoSync('error')).toBe(false)
    expect(shouldHoldAutoSync('syncing')).toBe(false)
    expect(shouldHoldAutoSync('offline')).toBe(false)
  })
})
