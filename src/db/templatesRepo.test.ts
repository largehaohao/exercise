import { describe, it, expect, beforeEach } from 'vitest'
import { createDb, type TrainingDB } from './database'
import * as categoriesRepo from './categoriesRepo'
import * as exercisesRepo from './exercisesRepo'
import * as sessionsRepo from './sessionsRepo'
import * as templatesRepo from './templatesRepo'

describe('templatesRepo', () => {
  let db: TrainingDB
  let ex1: number
  let ex2: number

  beforeEach(async () => {
    db = createDb('test-templates-repo')
    await db.delete()
    await db.open()
    const cat = await categoriesRepo.createCategory(db, { name: '有氧' })
    ex1 = await exercisesRepo.createExercise(db, {
      categoryId: cat, name: '投篮', groupLabel: '体育中心',
    })
    ex2 = await exercisesRepo.createExercise(db, {
      categoryId: cat, name: '战绳', groupLabel: '体育中心',
    })
    const s = await sessionsRepo.getOrCreateSession(db, '2026-07-28')
    await sessionsRepo.addExercisesToSession(db, s.id!, [ex1, ex2])
  })

  it('saves template and applies with overwrite/append', async () => {
    const source = await sessionsRepo.getOrCreateSession(db, '2026-07-28')
    const tplId = await templatesRepo.saveSessionAsTemplate(db, source.id!, '上肢日')
    const overwrite = await templatesRepo.applyTemplate(
      db, tplId, '2026-07-29', 'overwrite',
    )
    expect(overwrite.added).toBe(2)
    let items = await sessionsRepo.listSessionItems(
      db, (await sessionsRepo.getOrCreateSession(db, '2026-07-29')).id!,
    )
    expect(items.map((i) => i.name).sort()).toEqual(['投篮', '战绳'].sort())

    // append duplicate-skipped
    const append = await templatesRepo.applyTemplate(
      db, tplId, '2026-07-29', 'append',
    )
    expect(append.added).toBe(0)
  })

  it('finds template by trimmed exact name', async () => {
    const source = await sessionsRepo.getOrCreateSession(db, '2026-07-28')
    await templatesRepo.saveSessionAsTemplate(db, source.id!, '上肢日')
    expect((await templatesRepo.findTemplateByName(db, '  上肢日  '))?.name).toBe(
      '上肢日',
    )
    expect(await templatesRepo.findTemplateByName(db, '上肢')).toBeUndefined()
  })

  it('finds the newest template when duplicate names exist', async () => {
    const source = await sessionsRepo.getOrCreateSession(db, '2026-07-28')
    const day2 = await sessionsRepo.getOrCreateSession(db, '2026-07-29')
    await sessionsRepo.addExercisesToSession(db, day2.id!, [ex1])
    await templatesRepo.saveSessionAsTemplate(db, day2.id!, '重名模板')
    await templatesRepo.saveSessionAsTemplate(db, source.id!, '重名模板')

    const found = await templatesRepo.findTemplateByName(db, '重名模板')
    expect(found?.items.map((i) => i.exerciseId)).toEqual([ex1, ex2])
  })

  it('copying a date onto itself is a no-op and preserves completion', async () => {
    const source = await sessionsRepo.getOrCreateSession(db, '2026-07-28')
    const items = await sessionsRepo.listSessionItems(db, source.id!)
    await sessionsRepo.setItemCompleted(db, items[0].id!, true)

    const result = await templatesRepo.copySessionToDate(
      db,
      '2026-07-28',
      '2026-07-28',
      'overwrite',
    )
    expect(result.added).toBe(0)
    const after = await sessionsRepo.listSessionItems(db, source.id!)
    expect(after).toHaveLength(2)
    expect(after.map((i) => i.completed)).toEqual([true, false])
  })

  it('overwrites existing template content by name', async () => {
    const source = await sessionsRepo.getOrCreateSession(db, '2026-07-28')
    const id = await templatesRepo.saveSessionAsTemplate(db, source.id!, '上肢日')
    const day2 = await sessionsRepo.getOrCreateSession(db, '2026-07-29')
    await sessionsRepo.addExercisesToSession(db, day2.id!, [ex1])

    const replacedId = await templatesRepo.saveSessionAsTemplate(
      db,
      day2.id!,
      '上肢日',
      { overwrite: true },
    )
    expect(replacedId).toBe(id)
    const list = await templatesRepo.listTemplates(db)
    expect(list).toHaveLength(1)
    expect(list[0].items.map((i) => i.exerciseId)).toEqual([ex1])
  })

  it('copies a past day and skips missing exercises on template apply', async () => {
    await templatesRepo.copySessionToDate(db, '2026-07-28', '2026-07-30', 'overwrite')
    const target = await sessionsRepo.getOrCreateSession(db, '2026-07-30')
    expect(await sessionsRepo.listSessionItems(db, target.id!)).toHaveLength(2)

    const source = await sessionsRepo.getOrCreateSession(db, '2026-07-28')
    const tplId = await templatesRepo.saveSessionAsTemplate(db, source.id!, '残缺')
    await exercisesRepo.deleteExercise(db, ex1)
    const result = await templatesRepo.applyTemplate(
      db, tplId, '2026-07-31', 'overwrite',
    )
    expect(result.skippedMissing).toBe(1)
    expect(result.added).toBe(1)
    expect(result.notice).toContain('1')
  })

  it('carries over items whose library exercise was deleted', async () => {
    await exercisesRepo.deleteExercise(db, ex1)
    const result = await templatesRepo.copySessionToDate(
      db, '2026-07-28', '2026-07-30', 'append',
    )
    expect(result.added).toBe(2)
    const target = await sessionsRepo.getOrCreateSession(db, '2026-07-30')
    const items = await sessionsRepo.listSessionItems(db, target.id!)
    expect(items.map((i) => [i.name, i.exerciseId]).sort()).toEqual(
      [['战绳', ex2], ['投篮', null]].sort(),
    )

    // Copying the same day again must not duplicate them.
    const again = await templatesRepo.copySessionToDate(
      db, '2026-07-28', '2026-07-30', 'append',
    )
    expect(again.added).toBe(0)
  })

  it('leaves the day untouched when an overwrite fails', async () => {
    await expect(
      templatesRepo.applyTemplate(db, 9999, '2026-07-28', 'overwrite'),
    ).rejects.toThrow('模板不存在')
    const day = await sessionsRepo.getOrCreateSession(db, '2026-07-28')
    expect(await sessionsRepo.listSessionItems(db, day.id!)).toHaveLength(2)
  })
})
