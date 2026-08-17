import { describe, expect, it, beforeEach, afterEach } from 'vitest'
import { createDb, ensureDbReady, type TrainingDB } from '../db/database'
import {
  exportSnapshot,
  getLocalUpdatedAt,
  importSnapshot,
  planSync,
  setLocalUpdatedAt,
} from './snapshot'

describe('planSync', () => {
  it('pushes when remote empty and local has clock', () => {
    expect(planSync(100, 0, false)).toEqual({
      action: 'push',
      localUpdatedAt: 100,
    })
  })

  it('pulls when local empty and remote has data', () => {
    expect(planSync(0, 50, true)).toEqual({
      action: 'pull',
      remoteUpdatedAt: 50,
    })
  })

  it('compares clocks when both present', () => {
    expect(planSync(200, 100, true)).toEqual({
      action: 'push',
      localUpdatedAt: 200,
    })
    expect(planSync(50, 100, true)).toEqual({
      action: 'pull',
      remoteUpdatedAt: 100,
    })
    expect(planSync(100, 100, true)).toEqual({ action: 'noop' })
  })
})

describe('export/import snapshot', () => {
  let db: TrainingDB

  beforeEach(async () => {
    db = createDb(`sync-test-${Math.random()}`)
    await ensureDbReady(db)
  })

  afterEach(async () => {
    await db.delete()
  })

  it('round-trips library data and preserves sync clock', async () => {
    await setLocalUpdatedAt(db, 12345)
    const snap = await exportSnapshot(db)
    expect(snap.categories.length).toBeGreaterThan(0)

    const other = createDb(`sync-test-import-${Math.random()}`)
    await other.open()
    await importSnapshot(other, snap, 999)
    expect(await getLocalUpdatedAt(other)).toBe(999)
    const again = await exportSnapshot(other)
    expect(again.categories.map((c) => c.name)).toEqual(
      snap.categories.map((c) => c.name),
    )
    await other.delete()
  })

  it('does not resurrect seed categories deleted in a pulled snapshot', async () => {
    const snap = await exportSnapshot(db)
    const withoutAnkle = {
      ...snap,
      categories: snap.categories.filter((c) => c.name !== '脚踝'),
      exercises: snap.exercises.filter((e) => {
        const cat = snap.categories.find((c) => c.id === e.categoryId)
        return cat?.name !== '脚踝'
      }),
    }

    await importSnapshot(db, withoutAnkle, 50_000)
    const { seedIfEmpty } = await import('../db/seed')
    const repaired = await seedIfEmpty(db)
    expect(repaired.seeded).toBe(false)
    const names = (await db.categories.toArray()).map((c) => c.name)
    expect(names).not.toContain('脚踝')
  })
})
