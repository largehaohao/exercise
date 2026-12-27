import { describe, it, expect, beforeEach, vi } from 'vitest'
import { createDb, ensureDbReady } from './database'
import { runSilently } from './silentWrites'
import { onLocalDataChange } from './changeNotifier'

describe('local data change notifications', () => {
  const dbName = 'test-change-notifier'

  beforeEach(async () => {
    const db = createDb(dbName)
    await db.delete()
  })

  it('fires after a user edit', async () => {
    const db = createDb(dbName)
    await ensureDbReady(db)

    const seen = vi.fn()
    const off = onLocalDataChange(seen)

    await db.sessions.add({ date: '2026-08-04', updatedAt: Date.now() } as never)
    await new Promise((r) => setTimeout(r, 250))

    expect(seen).toHaveBeenCalled()
    off()
    db.close()
  })

  it('coalesces a burst of edits into a single notification', async () => {
    const db = createDb(dbName)
    await ensureDbReady(db)

    const seen = vi.fn()
    const off = onLocalDataChange(seen)

    const session = (await db.sessions.add({
      date: '2026-08-05',
      updatedAt: Date.now(),
    } as never)) as number
    for (let i = 0; i < 10; i++) {
      await db.sessionItems.add({
        sessionId: session,
        name: `x${i}`,
        categoryName: 'c',
        groupLabel: 'g',
        completed: false,
        sortOrder: i,
      } as never)
    }
    await new Promise((r) => setTimeout(r, 400))

    expect(seen).toHaveBeenCalledTimes(1)
    off()
    db.close()
  })

  it('stops firing once unsubscribed', async () => {
    const db = createDb(dbName)
    await ensureDbReady(db)

    const seen = vi.fn()
    onLocalDataChange(seen)()

    await db.sessions.add({ date: '2026-08-06', updatedAt: Date.now() } as never)
    await new Promise((r) => setTimeout(r, 250))

    expect(seen).not.toHaveBeenCalled()
    db.close()
  })

  // Importing a remote snapshot must not look like a local edit, or pulling
  // would immediately schedule a push of what we just pulled.
  it('stays silent for writes made in a silent transaction', async () => {
    const db = createDb(dbName)
    await ensureDbReady(db)

    const seen = vi.fn()
    const off = onLocalDataChange(seen)

    await runSilently(db, [db.sessions], async () => {
      await db.sessions.add({
        date: '2026-08-07',
        updatedAt: Date.now(),
      } as never)
    })
    await new Promise((r) => setTimeout(r, 250))

    expect(seen).not.toHaveBeenCalled()
    off()
    db.close()
  })

  // Two silent operations overlap at startup (App and auto-sync both prepare
  // the database), and the user may edit while one is still running.
  it('scopes silence to the transaction, not to everything in flight', async () => {
    const db = createDb(dbName)
    await ensureDbReady(db)

    const seen = vi.fn()
    const off = onLocalDataChange(seen)

    const silent = (date: string) =>
      runSilently(db, [db.sessions], async () => {
        await db.sessions.add({ date, createdAt: 0, updatedAt: 0 })
      })
    await Promise.all([silent('2026-08-08'), silent('2026-08-09')])
    await new Promise((r) => setTimeout(r, 150))
    expect(seen).not.toHaveBeenCalled()

    await Promise.all([
      silent('2026-08-10'),
      db.categories.add({ name: '新分类', sortOrder: 99 }),
    ])
    await new Promise((r) => setTimeout(r, 150))
    expect(seen).toHaveBeenCalledTimes(1)
    off()
    db.close()
  })
})
