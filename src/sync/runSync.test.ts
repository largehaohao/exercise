import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest'
import { createDb, ensureDbReady, type TrainingDB } from '../db/database'
import { addExercisesToSession, getOrCreateSession } from '../db/sessionsRepo'
import {
  bumpLocalUpdatedAt,
  exportSnapshot,
  getLocalUpdatedAt,
  getSyncBase,
  setLocalUpdatedAt,
  setSyncBase,
} from './snapshot'
import { resolveConflictUseCloud, runSync } from './runSync'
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
    await setSyncBase(db, 50)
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

  describe('when both sides may have changed', () => {
    const cloudData = {
      categories: [{ id: 1, name: '云端分类', sortOrder: 0 }],
      exercises: [],
      sessions: [],
      sessionItems: [],
      templates: [],
    }
    const names = async () =>
      (await db.categories.toArray()).map((category) => category.name)

    it('does not overwrite an edit made while the cloud copy was downloading', async () => {
      vi.mocked(api.getSync).mockImplementation(async () => {
        await db.categories.add({ name: '下载期间新增', sortOrder: 99 })
        return { updatedAt: Date.now() + 60_000, data: cloudData }
      })

      expect((await runSync(db)).status).toBe('conflict')
      expect(await names()).toContain('下载期间新增')
      expect(api.putSync).not.toHaveBeenCalled()
    })

    it('asks before edits on a never-synced device replace the cloud', async () => {
      await db.categories.add({ name: '离线新增', sortOrder: 99 })
      vi.mocked(api.getSync).mockResolvedValue({ updatedAt: 1000, data: cloudData })

      expect((await runSync(db)).status).toBe('conflict')
      expect(api.putSync).not.toHaveBeenCalled()

      await resolveConflictUseCloud(db)
      expect(await names()).toEqual(['云端分类'])
      expect(await getSyncBase(db)).toBe(1000)
    })

    it('asks when another device pushed after the last sync, whichever clock is newer', async () => {
      await setSyncBase(db, 100)
      await setLocalUpdatedAt(db, 300)
      vi.mocked(api.getSync).mockResolvedValue({ updatedAt: 200, data: cloudData })
      expect((await runSync(db)).status).toBe('conflict')

      await setLocalUpdatedAt(db, 150)
      expect((await runSync(db)).status).toBe('conflict')
      expect(api.putSync).not.toHaveBeenCalled()
    })
  })

  it('pushes without downloading the snapshot when the cloud has not moved', async () => {
    await setSyncBase(db, 100)
    await setLocalUpdatedAt(db, 100)
    await db.categories.add({ name: '新增', sortOrder: 99 })
    vi.mocked(api.getSync).mockImplementation(async (known) => ({
      updatedAt: known ?? 0,
      data: null,
      notModified: true,
    }))
    vi.mocked(api.putSync).mockImplementation(async (updatedAt) => ({
      ok: true,
      snapshot: { updatedAt, data: null },
    }))

    expect((await runSync(db)).status).toBe('pushed')
    expect(api.getSync).toHaveBeenCalledWith(100)
    expect(await getSyncBase(db)).toBe(await getLocalUpdatedAt(db))
    expect((await runSync(db)).status).toBe('idle')
    expect(api.putSync).toHaveBeenCalledTimes(1)
  })

  // A device whose clock runs slow used to stamp fresh edits "older" than the
  // snapshot they were made on, and the next sync pulled right over them.
  it('treats an edit as newer than the revision it was made on', async () => {
    const ahead = Date.now() + 3_600_000
    await setSyncBase(db, ahead)
    await setLocalUpdatedAt(db, ahead)
    await db.categories.add({ name: '新增', sortOrder: 99 })
    expect(await getLocalUpdatedAt(db)).toBeGreaterThan(ahead)
  })
})
