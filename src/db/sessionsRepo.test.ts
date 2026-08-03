import { describe, it, expect, beforeEach, afterEach } from 'vitest'
import { createDb, type TrainingDB } from './database'
import * as categoriesRepo from './categoriesRepo'
import * as exercisesRepo from './exercisesRepo'
import * as sessionsRepo from './sessionsRepo'

describe('sessionsRepo', () => {
  let db: TrainingDB
  let exerciseId: number

  beforeEach(async () => {
    db = createDb('test-sessions-repo')
    await db.delete()
    await db.open()
    const catId = await categoriesRepo.createCategory(db, { name: '核心' })
    exerciseId = await exercisesRepo.createExercise(db, {
      categoryId: catId,
      name: '死虫',
      groupLabel: '核心稳定',
    })
  })

  afterEach(async () => {
    await db.close()
  })

  it('getOrCreateSession is unique per date', async () => {
    const a = await sessionsRepo.getOrCreateSession(db, '2026-07-29')
    const b = await sessionsRepo.getOrCreateSession(db, '2026-07-29')
    expect(a.id).toBe(b.id)
  })

  it('is safe under concurrent creation (no duplicate or throw)', async () => {
    const [a, b] = await Promise.all([
      sessionsRepo.getOrCreateSession(db, '2026-07-30'),
      sessionsRepo.getOrCreateSession(db, '2026-07-30'),
    ])
    expect(a.id).toBe(b.id)
    expect(await db.sessions.count()).toBe(1)
  })

  it('adds exercises with snapshots and blocks duplicates', async () => {
    const session = await sessionsRepo.getOrCreateSession(db, '2026-07-29')
    const first = await sessionsRepo.addExercisesToSession(db, session.id!, [exerciseId])
    expect(first.added).toBe(1)
    const second = await sessionsRepo.addExercisesToSession(db, session.id!, [exerciseId])
    expect(second.added).toBe(0)
    expect(second.skipped).toBe(1)

    const items = await sessionsRepo.listSessionItems(db, session.id!)
    expect(items).toHaveLength(1)
    expect(items[0]).toMatchObject({
      name: '死虫',
      categoryName: '核心',
      groupLabel: '核心稳定',
      completed: false,
      exerciseId,
    })

    await sessionsRepo.setItemCompleted(db, items[0].id!, true)
    await sessionsRepo.setItemNote(db, items[0].id!, '3x10')
    const updated = await sessionsRepo.listSessionItems(db, session.id!)
    expect(updated[0].completed).toBe(true)
    expect(updated[0].note).toBe('3x10')

    await sessionsRepo.deleteItem(db, items[0].id!)
    expect(await sessionsRepo.listSessionItems(db, session.id!)).toHaveLength(0)
  })

  it('reorders items', async () => {
    const session = await sessionsRepo.getOrCreateSession(db, '2026-07-29')
    const cat = await categoriesRepo.createCategory(db, { name: 'T' })
    const a = await exercisesRepo.createExercise(db, {
      categoryId: cat,
      name: 'A',
      groupLabel: 'g',
    })
    const b = await exercisesRepo.createExercise(db, {
      categoryId: cat,
      name: 'B',
      groupLabel: 'g',
    })
    await sessionsRepo.addExercisesToSession(db, session.id!, [a, b])
    const items = await sessionsRepo.listSessionItems(db, session.id!)
    await sessionsRepo.reorderItems(db, session.id!, [items[1].id!, items[0].id!])
    const next = await sessionsRepo.listSessionItems(db, session.id!)
    expect(next.map((i) => i.name)).toEqual(['B', 'A'])
  })

  it('deletes multiple items', async () => {
    const session = await sessionsRepo.getOrCreateSession(db, '2026-07-29')
    const cat = await categoriesRepo.createCategory(db, { name: 'T' })
    const a = await exercisesRepo.createExercise(db, {
      categoryId: cat,
      name: 'A',
      groupLabel: 'g',
    })
    const b = await exercisesRepo.createExercise(db, {
      categoryId: cat,
      name: 'B',
      groupLabel: 'g',
    })
    const c = await exercisesRepo.createExercise(db, {
      categoryId: cat,
      name: 'C',
      groupLabel: 'g',
    })
    await sessionsRepo.addExercisesToSession(db, session.id!, [a, b, c])
    const items = await sessionsRepo.listSessionItems(db, session.id!)
    await sessionsRepo.deleteItems(db, [items[0].id!, items[2].id!])
    const next = await sessionsRepo.listSessionItems(db, session.id!)
    expect(next.map((i) => i.name)).toEqual(['B'])
  })

  it('deletes a session and its items', async () => {
    const session = await sessionsRepo.getOrCreateSession(db, '2026-07-29')
    await sessionsRepo.addExercisesToSession(db, session.id!, [exerciseId])
    await sessionsRepo.deleteSession(db, session.id!)
    expect(await db.sessions.get(session.id!)).toBeUndefined()
    expect(await sessionsRepo.listSessionItems(db, session.id!)).toHaveLength(0)
  })
})
