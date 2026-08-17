import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest'
import { createDb, ensureDbReady, type TrainingDB } from '../db/database'
import { bumpLocalUpdatedAt, getLocalUpdatedAt, setLocalUpdatedAt } from './snapshot'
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
})
