import type { TrainingDB } from './database'
import { SEED_CATALOG } from './seed-catalog'
import { getActiveUserId } from './usersRepo'

function seedFlag(userId: number): string {
  return `catalog-seeded:${userId}`
}

export async function seedIfEmpty(
  db: TrainingDB,
): Promise<{ seeded: boolean }> {
  const userId = await getActiveUserId(db)
  const flagKey = seedFlag(userId)

  return db.transaction('rw', db.categories, db.exercises, db.meta, async () => {
    const flagged = await db.meta.get(flagKey)
    if (flagged) return { seeded: false }

    const count = await db.categories.where('userId').equals(userId).count()
    if (count > 0) {
      await db.meta.put({ key: flagKey, value: '1' })
      return { seeded: false }
    }

    for (let ci = 0; ci < SEED_CATALOG.length; ci++) {
      const cat = SEED_CATALOG[ci]
      const categoryId = (await db.categories.add({
        userId,
        name: cat.name,
        emoji: cat.emoji,
        sortOrder: ci,
      })) as number
      let sortOrder = 0
      for (const [groupLabel, names] of Object.entries(cat.groups)) {
        for (const name of names) {
          await db.exercises.add({
            userId,
            categoryId,
            name,
            groupLabel,
            sortOrder: sortOrder++,
          })
        }
      }
    }
    await db.meta.put({ key: flagKey, value: '1' })
    return { seeded: true }
  })
}
