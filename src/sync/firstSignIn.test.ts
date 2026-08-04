import { describe, it, expect, beforeEach } from 'vitest'
import { createDb, ensureDbReady } from '../db/database'
import { getLocalUpdatedAt } from './snapshot'
import { planSync } from './snapshot'

describe('first sign-in on a fresh per-user database', () => {
  const dbName = 'test-first-signin'

  beforeEach(async () => {
    const db = createDb(dbName)
    await db.delete()
  })

  // Seeding writes ~100 rows. If those writes bump the sync clock, a brand
  // new account database looks "newer" than the cloud snapshot and pushes
  // the bare seed catalog over the user's real data.
  it('does not look newer than the cloud after seeding', async () => {
    const db = createDb(dbName)
    await ensureDbReady(db)
    // Let the debounced bump (50ms) land if it is going to.
    await new Promise((r) => setTimeout(r, 200))

    const localUpdatedAt = await getLocalUpdatedAt(db)
    const remoteUpdatedAt = Date.now() - 60_000

    const plan = planSync(localUpdatedAt, remoteUpdatedAt, true)
    expect(plan.action).toBe('pull')
    db.close()
  })
})
