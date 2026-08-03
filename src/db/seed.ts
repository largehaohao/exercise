import type { TrainingDB } from './database'
import { SEED_CATALOG } from './seed-catalog'

const SEED_FLAG = 'catalog-seeded'

export async function seedIfEmpty(
  db: TrainingDB,
): Promise<{ seeded: boolean }> {
  return db.transaction('rw', db.categories, db.exercises, db.meta, async () => {
    const flagged = await db.meta.get(SEED_FLAG)
    if (flagged) return { seeded: false }

    const count = await db.categories.count()
    if (count > 0) {
      await db.meta.put({ key: SEED_FLAG, value: '1' })
      return { seeded: false }
    }

    for (let ci = 0; ci < SEED_CATALOG.length; ci++) {
      const cat = SEED_CATALOG[ci]
      const categoryId = (await db.categories.add({
        name: cat.name,
        emoji: cat.emoji,
        sortOrder: ci,
      })) as number
      let sortOrder = 0
      for (const [groupLabel, names] of Object.entries(cat.groups)) {
        for (const name of names) {
          await db.exercises.add({
            categoryId,
            name,
            groupLabel,
            sortOrder: sortOrder++,
          })
        }
      }
    }
    await db.meta.put({ key: SEED_FLAG, value: '1' })
    return { seeded: true }
  })
}
