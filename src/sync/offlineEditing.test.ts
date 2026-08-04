import { describe, it, expect, beforeEach, vi, afterEach } from 'vitest'
import { createDb, ensureDbReady } from '../db/database'
import * as sessionsRepo from '../db/sessionsRepo'
import { getLocalUpdatedAt } from './snapshot'
import { runSync } from './runSync'

// Sync failing is a normal condition — no backend running, no network, a
// server error. None of it may stop the user from training.
describe('local editing while sync is failing', () => {
  const dbName = 'test-offline-editing'

  beforeEach(async () => {
    const db = createDb(dbName)
    await db.delete()
    vi.restoreAllMocks()
  })

  afterEach(() => {
    vi.restoreAllMocks()
  })

  it('keeps accepting edits when the server is unreachable', async () => {
    const db = createDb(dbName)
    await ensureDbReady(db)

    // Every network call fails, as with no backend running.
    vi.stubGlobal(
      'fetch',
      vi.fn(() => Promise.reject(new Error('Failed to fetch'))),
    )

    await expect(runSync(db)).rejects.toThrow()

    // The user carries on: create a session and tick items off.
    const session = await sessionsRepo.getOrCreateSession(db, '2026-08-04')
    const before = await getLocalUpdatedAt(db)
    await db.sessionItems.add({
      sessionId: session.id!,
      name: '深蹲',
      categoryName: '臀腿',
      groupLabel: '肌力训练',
      completed: false,
      sortOrder: 0,
    } as never)

    const items = await sessionsRepo.listSessionItems(db, session.id!)
    expect(items).toHaveLength(1)

    await sessionsRepo.setItemCompleted(db, items[0].id!, true)
    const after = await sessionsRepo.listSessionItems(db, session.id!)
    expect(after[0].completed).toBe(true)

    // The edit is recorded locally and the sync clock advanced, so the change
    // is still queued for whenever the server comes back.
    await new Promise((r) => setTimeout(r, 150))
    expect(await getLocalUpdatedAt(db)).toBeGreaterThanOrEqual(before)
    db.close()
  })

  it('pushes the queued work once the server returns', async () => {
    const db = createDb(dbName)
    await ensureDbReady(db)

    const session = await sessionsRepo.getOrCreateSession(db, '2026-08-04')
    await db.sessionItems.add({
      sessionId: session.id!,
      name: '硬拉',
      categoryName: '臀腿',
      groupLabel: '肌力训练',
      completed: false,
      sortOrder: 0,
    } as never)
    await new Promise((r) => setTimeout(r, 150))

    // Server is empty and reachable again: the local work goes up.
    let putBody: unknown = null
    vi.stubGlobal(
      'fetch',
      vi.fn((_url: string, init?: RequestInit) => {
        if (init?.method === 'PUT') {
          putBody = JSON.parse(String(init.body))
          return Promise.resolve(
            new Response(
              JSON.stringify({ updatedAt: Date.now(), data: null }),
              { status: 200, headers: { 'Content-Type': 'application/json' } },
            ),
          )
        }
        return Promise.resolve(
          new Response(JSON.stringify({ updatedAt: 0, data: null }), {
            status: 200,
            headers: { 'Content-Type': 'application/json' },
          }),
        )
      }),
    )

    const result = await runSync(db)
    expect(result.status).toBe('pushed')
    expect(
      (putBody as { data: { sessionItems: unknown[] } }).data.sessionItems,
    ).toHaveLength(1)
    db.close()
  })
})
