import { describe, it, expect, beforeEach } from 'vitest'
import { createDb, type TrainingDB } from './database'
import * as categoriesRepo from './categoriesRepo'
import * as exercisesRepo from './exercisesRepo'

describe('library repos', () => {
  let db: TrainingDB
  beforeEach(async () => {
    db = createDb('test-library-repos')
    await db.delete()
    await db.open()
  })

  it('creates, renames, reorders categories and cascade-deletes exercises', async () => {
    const a = await categoriesRepo.createCategory(db, { name: '脚踝', emoji: '🦶' })
    const b = await categoriesRepo.createCategory(db, { name: '核心', emoji: '🧱' })
    await exercisesRepo.createExercise(db, {
      categoryId: a,
      name: '提踵',
      groupLabel: '肌力训练',
    })
    await categoriesRepo.reorderCategories(db, [b, a])
    const list = await categoriesRepo.listCategories(db)
    expect(list.map((c) => c.name)).toEqual(['核心', '脚踝'])

    await categoriesRepo.renameCategory(db, a, '足踝')
    expect((await db.categories.get(a))!.name).toBe('足踝')

    await categoriesRepo.deleteCategory(db, a)
    expect(await db.categories.get(a)).toBeUndefined()
    expect(await db.exercises.where('categoryId').equals(a).count()).toBe(0)
  })

  it('CRUD exercises within a category', async () => {
    const catId = await categoriesRepo.createCategory(db, { name: '手臂' })
    const id = await exercisesRepo.createExercise(db, {
      categoryId: catId,
      name: '二头弯举',
      groupLabel: '肱二头肌',
      note: '3x10',
    })
    await exercisesRepo.updateExercise(db, id, { name: '锤式弯举', note: undefined })
    const rows = await exercisesRepo.listExercisesByCategory(db, catId)
    expect(rows).toHaveLength(1)
    expect(rows[0].name).toBe('锤式弯举')
    await exercisesRepo.deleteExercise(db, id)
    expect(await exercisesRepo.listExercisesByCategory(db, catId)).toHaveLength(0)
  })
})
