import { describe, it, expect, beforeEach, afterEach } from 'vitest'
import { createDb } from './database'
import {
  activeDbName,
  claimDbForUser,
  releaseDbForUser,
  ANON_DB_NAME,
} from './scopedDb'

describe('per-user database scoping', () => {
  beforeEach(() => {
    localStorage.clear()
  })

  afterEach(() => {
    localStorage.clear()
  })

  it('uses the anonymous database when signed out', () => {
    expect(activeDbName()).toBe(ANON_DB_NAME)
  })

  it('gives each cloud user a distinct database', () => {
    claimDbForUser(7)
    const a = activeDbName()
    claimDbForUser(8)
    const b = activeDbName()
    expect(a).not.toBe(b)
    expect(a).not.toBe(ANON_DB_NAME)
    expect(b).not.toBe(ANON_DB_NAME)
  })

  it('returns the same database for the same user across sessions', () => {
    claimDbForUser(7)
    const first = activeDbName()
    releaseDbForUser()
    claimDbForUser(7)
    expect(activeDbName()).toBe(first)
  })

  it('falls back to the anonymous database after logout', () => {
    claimDbForUser(7)
    releaseDbForUser()
    expect(activeDbName()).toBe(ANON_DB_NAME)
  })

  // The actual reported bug: data written while signed in as one user must
  // not be visible after switching to another account.
  it('does not leak rows between two users', async () => {
    claimDbForUser(101)
    const dbA = createDb(activeDbName())
    await dbA.open()
    await dbA.sessions.add({
      date: '2026-08-04',
      updatedAt: Date.now(),
    } as never)
    expect(await dbA.sessions.count()).toBe(1)
    dbA.close()

    releaseDbForUser()
    claimDbForUser(102)
    const dbB = createDb(activeDbName())
    await dbB.open()
    expect(await dbB.sessions.count()).toBe(0)
    dbB.close()

    await dbA.delete()
    await dbB.delete()
  })
})
