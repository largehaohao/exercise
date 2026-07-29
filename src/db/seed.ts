import type { TrainingDB } from './database'
import { SEED_CATALOG } from './seed-catalog'

export async function seedIfEmpty(
  db: TrainingDB,
): Promise<{ seeded: boolean }> {
  const count = await db.categories.count()
  if (count > 0) return { seeded: false }

  await db.transaction('rw', db.categories, db.exercises, async () => {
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
  })
  return { seeded: true }
}
