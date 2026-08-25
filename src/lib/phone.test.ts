import { describe, expect, it } from 'vitest'
import { normalizePhone } from './phone'

describe('normalizePhone', () => {
  it('accepts plain and +86 prefixed numbers', () => {
    expect(normalizePhone('13800138000')).toBe('13800138000')
    expect(normalizePhone('+8613800138000')).toBe('13800138000')
    expect(normalizePhone('+86 13800138000')).toBe('13800138000')
    expect(normalizePhone('+86-138-0013-8000')).toBe('13800138000')
  })

  it('rejects invalid numbers', () => {
    expect(normalizePhone('12345')).toBeNull()
  })
})
