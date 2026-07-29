import { describe, it, expect, beforeEach } from 'vitest'
import { createDb, type TrainingDB } from './database'
import * as categoriesRepo from './categoriesRepo'
import * as exercisesRepo from './exercisesRepo'
import * as sessionsRepo from './sessionsRepo'
import { aggregateStats, listSessionsWithProgress } from './stats'

describe('stats', () => {
  let db: TrainingDB
  beforeEach(async () => {
    db = createDb('test-stats')
    await db.delete()
    await db.open()
    const cat = await categoriesRepo.createCategory(db, { name: '核心' })
    const ex = await exercisesRepo.createExercise(db, {
      categoryId: cat, name: '死虫', groupLabel: '核心稳定',
    })
    const s1 = await sessionsRepo.getOrCreateSession(db, '2026-07-28')
    await sessionsRepo.addExercisesToSession(db, s1.id!, [ex])
    const items = await sessionsRepo.listSessionItems(db, s1.id!)
    await sessionsRepo.setItemCompleted(db, items[0].id!, true)

    const s2 = await sessionsRepo.getOrCreateSession(db, '2026-07-29')
    await sessionsRepo.addExercisesToSession(db, s2.id!, [ex])
    // 0/1 completed
  })

  it('lists sessions newest first with progress', async () => {
    const list = await listSessionsWithProgress(db)
    expect(list[0].session.date).toBe('2026-07-29')
    expect(list[0]).toMatchObject({ completed: 0, total: 1, rate: 0 })
    expect(list[1]).toMatchObject({ completed: 1, total: 1, rate: 1 })
  })

  it('aggregates 7/30 day averages', async () => {
    const stats = await aggregateStats(db, '2026-07-29')
    expect(stats.trainingDays).toBe(2)
    expect(stats.totalCompleted).toBe(1)
    expect(stats.avg7).toBe(0.5)
    expect(stats.avg30).toBe(0.5)
  })
})
