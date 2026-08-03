import { describe, it, expect, beforeEach } from 'vitest'
import { openTestDb } from './testHelpers'
import { seedIfEmpty } from './seed'
import { SEED_CATALOG } from './seed-catalog'
import { getActiveUserId } from './usersRepo'

describe('seedIfEmpty', () => {
  const dbName = 'test-seed-db'

  beforeEach(async () => {
    const db = await openTestDb(dbName)
    await db.close()
  })

  it('inserts all seed categories and exercises once', async () => {
    const db = await openTestDb(dbName)
    const first = await seedIfEmpty(db)
    expect(first.seeded).toBe(true)

    const userId = await getActiveUserId(db)
    const categories = await db.categories
      .where('userId')
      .equals(userId)
      .sortBy('sortOrder')
    expect(categories.map((c) => c.name)).toEqual([
      '脚踝', '臀腿', '核心', '背部', '肩膀', '手臂', '胸部', '有氧',
    ])

    const expectedExerciseCount = SEED_CATALOG.reduce(
      (n, cat) => n + Object.values(cat.groups).reduce((m, arr) => m + arr.length, 0),
      0,
    )
    expect(await db.exercises.where('userId').equals(userId).count()).toBe(expectedExerciseCount)

    const names = (await db.exercises.where('userId').equals(userId).toArray()).map((e) => e.name)
    expect(names).toContain('单腿站立平衡 · 晃动')
    expect(names).toContain('单腿站立平衡 · 负重')
    expect(names).toContain('单腿站立平衡 · 闭眼')
    expect(names).not.toContain('单腿站立平衡')
    expect(names).toContain('原地高抬腿：10 min')

    const second = await seedIfEmpty(db)
    expect(second.seeded).toBe(false)
    expect(await db.exercises.where('userId').equals(userId).count()).toBe(expectedExerciseCount)
    db.close()
  })

  it('does not re-seed after the user clears the library', async () => {
    const db = await openTestDb(dbName)
    await seedIfEmpty(db)
    const userId = await getActiveUserId(db)
    await db.categories.where('userId').equals(userId).delete()
    await db.exercises.where('userId').equals(userId).delete()

    const again = await seedIfEmpty(db)
    expect(again.seeded).toBe(false)
    expect(await db.categories.where('userId').equals(userId).count()).toBe(0)
    expect(await db.exercises.where('userId').equals(userId).count()).toBe(0)
    db.close()
  })
})
