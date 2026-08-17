import { describe, it, expect, beforeEach } from 'vitest'
import { createDb, ensureDbReady } from '../db/database'
import { getOrCreateSession, addExercisesToSession } from '../db/sessionsRepo'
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

  // TodayView calls getOrCreateSession on appear. Creating that empty
  // placeholder used to bump syncUpdatedAt to "now", so a second device
  // looked newer than the cloud and pushed a seed catalog (no today's
  // items) over the first device's data.
  it('does not look newer than the cloud after opening an empty today view', async () => {
    const db = createDb(dbName)
    await ensureDbReady(db)
    await new Promise((r) => setTimeout(r, 200))

    await getOrCreateSession(db, '2026-08-17')
    await new Promise((r) => setTimeout(r, 200))

    const localUpdatedAt = await getLocalUpdatedAt(db)
    expect(localUpdatedAt).toBe(0)
    expect(planSync(localUpdatedAt, Date.now() - 60_000, true).action).toBe(
      'pull',
    )
    db.close()
  })

  it('still bumps the clock when the user adds a real item', async () => {
    const db = createDb(dbName)
    await ensureDbReady(db)
    await new Promise((r) => setTimeout(r, 200))

    const session = await getOrCreateSession(db, '2026-08-17')
    const exercise = await db.exercises.toCollection().first()
    expect(exercise?.id).toBeTruthy()
    await addExercisesToSession(db, session.id!, [exercise!.id!])
    await new Promise((r) => setTimeout(r, 200))

    expect(await getLocalUpdatedAt(db)).toBeGreaterThan(0)
    db.close()
  })
})
