import { describe, it, expect, beforeEach } from 'vitest'
import { openTestDb } from './testHelpers'
import type { TrainingDB } from './database'
import * as categoriesRepo from './categoriesRepo'
import * as exercisesRepo from './exercisesRepo'
import { getActiveUserId } from './usersRepo'

describe('library repos', () => {
  let db: TrainingDB
  beforeEach(async () => {
    db = await openTestDb('test-library-repos')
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

  it('rejects duplicate category names and merges legacy duplicates', async () => {
    const userId = await getActiveUserId(db)
    const id = await categoriesRepo.createCategory(db, { name: '脚踝' })
    await expect(
      categoriesRepo.createCategory(db, { name: ' 脚踝 ' }),
    ).rejects.toThrow('已存在同名分类')

    const duplicateId = (await db.categories.add({
      userId,
      name: '脚踝',
      sortOrder: 1,
    })) as number
    await exercisesRepo.createExercise(db, {
      categoryId: duplicateId,
      name: '测试动作',
      groupLabel: '测试',
    })
    await categoriesRepo.normalizeCategories(db)

    expect(await db.categories.where('userId').equals(userId).count()).toBe(1)
    expect((await db.exercises.toArray())[0].categoryId).toBe(id)
  })

  it('merges duplicate exercises after category consolidation', async () => {
    const userId = await getActiveUserId(db)
    const id = await categoriesRepo.createCategory(db, { name: '核心' })
    const duplicateCategoryId = (await db.categories.add({
      userId,
      name: '核心',
      sortOrder: 1,
    })) as number
    const canonicalExerciseId = await exercisesRepo.createExercise(db, {
      categoryId: id,
      name: '死虫',
      groupLabel: '稳定',
    })
    const duplicateExerciseId = await exercisesRepo.createExercise(db, {
      categoryId: duplicateCategoryId,
      name: '死虫',
      groupLabel: '稳定',
    })
    const templateId = (await db.templates.add({
      userId,
      name: '核心模板',
      createdAt: Date.now(),
      items: [{ exerciseId: duplicateExerciseId, nameSnapshot: '死虫' }],
    })) as number

    await categoriesRepo.normalizeCategories(db)

    expect(await db.exercises.count()).toBe(1)
    expect((await db.templates.get(templateId))!.items[0].exerciseId).toBe(
      canonicalExerciseId,
    )
  })
})
