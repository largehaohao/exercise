import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest'
import { createDb, ensureDbReady, type TrainingDB } from '../db/database'
import { addExercisesToSession, getOrCreateSession } from '../db/sessionsRepo'
import {
  bumpLocalUpdatedAt,
  exportSnapshot,
  getLocalUpdatedAt,
  setLocalUpdatedAt,
} from './snapshot'
import { runSync } from './runSync'
import * as api from '../api/sync'

vi.mock('../api/sync', () => ({
  getSync: vi.fn(),
  putSync: vi.fn(),
}))

describe('runSync push clock', () => {
  let db: TrainingDB

  beforeEach(async () => {
    db = createDb(`run-sync-${Math.random()}`)
    await ensureDbReady(db)
    vi.mocked(api.getSync).mockReset()
    vi.mocked(api.putSync).mockReset()
  })

  afterEach(async () => {
    await db.delete()
  })

  it('keeps a newer local clock when an edit lands during push', async () => {
    await setLocalUpdatedAt(db, 100)
    vi.mocked(api.getSync).mockResolvedValue({
      updatedAt: 50,
      data: { categories: [], exercises: [], sessions: [], sessionItems: [], templates: [] },
    })
    vi.mocked(api.putSync).mockImplementation(async () => {
      await bumpLocalUpdatedAt(db)
      return { ok: true, snapshot: { updatedAt: 100, data: null } }
    })

    const result = await runSync(db)
    expect(result.status).toBe('pushed')
    expect(await getLocalUpdatedAt(db)).toBeGreaterThan(100)
  })

  it('second device opening today pulls the web session instead of overwriting it', async () => {
    const web = createDb(`web-${Math.random()}`)
    await ensureDbReady(web)
    const exercise = await web.exercises.toCollection().first()
    expect(exercise?.id).toBeTruthy()
    const session = await getOrCreateSession(web, '2026-08-17')
    await addExercisesToSession(web, session.id!, [exercise!.id!])
    await new Promise((r) => setTimeout(r, 200))

    const cloud = await exportSnapshot(web)
    const cloudClock = await getLocalUpdatedAt(web)
    expect(cloud.sessionItems.length).toBeGreaterThan(0)
    expect(cloudClock).toBeGreaterThan(0)
    await web.delete()

    await getOrCreateSession(db, '2026-08-17')
    await new Promise((r) => setTimeout(r, 200))
    expect(await getLocalUpdatedAt(db)).toBe(0)

    vi.mocked(api.getSync).mockResolvedValue({
      updatedAt: cloudClock,
      data: cloud,
    })

    const result = await runSync(db)
    expect(result.status).toBe('pulled')
    expect(api.putSync).not.toHaveBeenCalled()

    const items = await db.sessionItems.toArray()
    expect(items.map((item) => item.name)).toEqual(
      cloud.sessionItems.map((item) => item.name),
    )
  })
})
