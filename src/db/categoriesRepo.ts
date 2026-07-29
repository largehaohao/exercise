import type { TrainingDB } from './database'
import type { Category } from './types'

export async function listCategories(db: TrainingDB): Promise<Category[]> {
  return db.categories.orderBy('sortOrder').toArray()
}

export async function createCategory(
  db: TrainingDB,
  input: { name: string; emoji?: string },
): Promise<number> {
  const max = await db.categories.orderBy('sortOrder').last()
  const sortOrder = (max?.sortOrder ?? -1) + 1
  const id = await db.categories.add({
    name: input.name.trim(),
    emoji: input.emoji,
    sortOrder,
  })
  return id as number
}

export async function renameCategory(
  db: TrainingDB,
  id: number,
  name: string,
): Promise<void> {
  await db.categories.update(id, { name: name.trim() })
}

export async function deleteCategory(db: TrainingDB, id: number): Promise<void> {
  await db.transaction('rw', db.categories, db.exercises, async () => {
    await db.exercises.where('categoryId').equals(id).delete()
    await db.categories.delete(id)
  })
}

export async function reorderCategories(
  db: TrainingDB,
  orderedIds: number[],
): Promise<void> {
  await db.transaction('rw', db.categories, async () => {
    await Promise.all(
      orderedIds.map((id, index) => db.categories.update(id, { sortOrder: index })),
    )
  })
}
