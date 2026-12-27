import { describe, it, expect, beforeEach } from 'vitest'
import { createDb } from './database'
import { SEED_VERIFIED, seedIfEmpty } from './seed'
import { SEED_CATALOG } from './seed-catalog'

describe('seedIfEmpty', () => {
  const dbName = 'test-seed-db'

  beforeEach(async () => {
    const db = createDb(dbName)
    await db.delete()
  })

  it('inserts all seed categories and exercises once', async () => {
    const db = createDb(dbName)
    await db.open()
    const first = await seedIfEmpty(db)
    expect(first.seeded).toBe(true)

    const categories = await db.categories.orderBy('sortOrder').toArray()
    expect(categories.map((c) => c.name)).toEqual([
      '脚踝', '臀腿', '核心', '背部', '肩膀', '手臂', '胸部', '有氧',
    ])

    const expectedExerciseCount = SEED_CATALOG.reduce(
      (n, cat) => n + Object.values(cat.groups).reduce((m, arr) => m + arr.length, 0),
      0,
    )
    expect(await db.exercises.count()).toBe(expectedExerciseCount)

    // nested variants expanded
    const names = (await db.exercises.toArray()).map((e) => e.name)
    expect(names).toContain('单腿站立平衡 · 晃动')
    expect(names).toContain('单腿站立平衡 · 负重')
    expect(names).toContain('单腿站立平衡 · 闭眼')
    expect(names).not.toContain('单腿站立平衡')

    // aerobic duration kept in name
    expect(names).toContain('原地高抬腿：10 min')

    const second = await seedIfEmpty(db)
    expect(second.seeded).toBe(false)
    expect(await db.exercises.count()).toBe(expectedExerciseCount)
    db.close()
  })

  // A seed that dies partway (tab closed, refresh) used to leave the flag set
  // with only the first categories populated, and nothing ever repaired it —
  // the user was stuck with a permanently truncated library.
  it('completes a seed that was interrupted partway through', async () => {
    const db = createDb(dbName)
    await db.open()
    await seedIfEmpty(db)

    // Simulate the interrupted state: the first two categories survived, the
    // rest never got written, but the flag says seeding already happened.
    const keep = (await db.categories.orderBy('sortOrder').toArray()).slice(0, 2)
    const keepIds = keep.map((c) => c.id!)
    await db.categories.where('id').noneOf(keepIds).delete()
    await db.exercises.where('categoryId').noneOf(keepIds).delete()

    // A store written by an older build never had its seed verified.
    await db.meta.delete(SEED_VERIFIED)

    const beforeCats = await db.categories.count()
    expect(beforeCats).toBe(2)

    const repaired = await seedIfEmpty(db)
    expect(repaired.seeded).toBe(true)

    const names = (await db.categories.orderBy('sortOrder').toArray()).map(
      (c) => c.name,
    )
    for (const cat of SEED_CATALOG) {
      expect(names).toContain(cat.name)
    }

    const expectedExerciseCount = SEED_CATALOG.reduce(
      (n, cat) =>
        n + Object.values(cat.groups).reduce((m, arr) => m + arr.length, 0),
      0,
    )
    expect(await db.exercises.count()).toBe(expectedExerciseCount)
    db.close()
  })

  // The observed failure: the category row was written but the transaction
  // died before its exercises, leaving a category that renders as empty.
  it('refills a seeded category left with no exercises', async () => {
    const db = createDb(dbName)
    await db.open()
    await seedIfEmpty(db)

    const target = await db.categories.where('name').equals('核心').first()
    await db.exercises.where('categoryId').equals(target!.id!).delete()
    expect(await db.exercises.where('categoryId').equals(target!.id!).count())
      .toBe(0)
    await db.meta.delete(SEED_VERIFIED)

    const repaired = await seedIfEmpty(db)
    expect(repaired.seeded).toBe(true)

    const expected = Object.values(
      SEED_CATALOG.find((c) => c.name === '核心')!.groups,
    ).reduce((n, arr) => n + arr.length, 0)
    expect(
      await db.exercises.where('categoryId').equals(target!.id!).count(),
    ).toBe(expected)
    // Repair must not duplicate the category itself.
    expect(await db.categories.where('name').equals('核心').count()).toBe(1)
    db.close()
  })

  // The repair must not resurrect a library the user deliberately emptied.
  it('does not re-seed after the user clears the library', async () => {
    const db = createDb(dbName)
    await db.open()
    await seedIfEmpty(db)
    await db.categories.clear()
    await db.exercises.clear()

    const again = await seedIfEmpty(db)
    expect(again.seeded).toBe(false)
    expect(await db.categories.count()).toBe(0)
    expect(await db.exercises.count()).toBe(0)
    db.close()
  })

  it('keeps the presets the user deleted, renamed or emptied that way', async () => {
    const db = createDb(dbName)
    await db.open()
    await seedIfEmpty(db)

    const byName = async (name: string) =>
      (await db.categories.where('name').equals(name).first())!.id!
    const ankle = await byName('脚踝')
    await db.exercises.where('categoryId').equals(ankle).delete()
    await db.categories.delete(ankle)
    await db.categories.update(await byName('背部'), { name: '我的背部' })
    const core = await byName('核心')
    await db.exercises.where('categoryId').equals(core).delete()

    expect((await seedIfEmpty(db)).seeded).toBe(false)
    const names = (await db.categories.toArray()).map((c) => c.name)
    expect(names).not.toContain('脚踝')
    expect(names).not.toContain('背部')
    expect(names).toContain('我的背部')
    expect(await db.exercises.where('categoryId').equals(core).count()).toBe(0)
    db.close()
  })
})
