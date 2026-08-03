import Dexie from 'dexie'
import type { TrainingDB } from './database'
import type { Category } from './types'
import { getActiveUserId } from './usersRepo'

function normalizeName(name: string): string {
  return name.trim().toLocaleLowerCase('zh-CN')
}

async function assertNameAvailable(
  db: TrainingDB,
  userId: number,
  name: string,
  exceptId?: number,
): Promise<void> {
  const normalized = normalizeName(name)
  if (!normalized) throw new Error('分类名称不能为空')
  const existing = (await db.categories.where('userId').equals(userId).toArray()).find(
    (category) =>
      category.id !== exceptId && normalizeName(category.name) === normalized,
  )
  if (existing) throw new Error('已存在同名分类')
}

export async function listCategories(db: TrainingDB): Promise<Category[]> {
  const userId = await getActiveUserId(db)
  return db.categories.where('[userId+sortOrder]').between([userId, 0], [userId, Dexie.maxKey]).sortBy('sortOrder')
}

export async function createCategory(
  db: TrainingDB,
  input: { name: string; emoji?: string },
): Promise<number> {
  const userId = await getActiveUserId(db)
  await assertNameAvailable(db, userId, input.name)
  const max = await db.categories
    .where('[userId+sortOrder]')
    .between([userId, 0], [userId, Dexie.maxKey])
    .last()
  const sortOrder = (max?.sortOrder ?? -1) + 1
  const id = await db.categories.add({
    userId,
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
  const userId = await getActiveUserId(db)
  await assertNameAvailable(db, userId, name, id)
  await db.categories.update(id, { name: name.trim() })
}

export async function normalizeCategories(db: TrainingDB): Promise<void> {
  const userId = await getActiveUserId(db)
  await db.transaction(
    'rw',
    db.categories,
    db.exercises,
    db.sessionItems,
    db.templates,
    async () => {
      const categories = await db.categories
        .where('[userId+sortOrder]')
        .between([userId, 0], [userId, Dexie.maxKey])
        .sortBy('sortOrder')
      const canonicalByName = new Map<string, Category>()

      for (const category of categories) {
        const normalized = normalizeName(category.name)
        const canonical = canonicalByName.get(normalized)
        if (!canonical) {
          canonicalByName.set(normalized, category)
          if (category.name !== category.name.trim()) {
            await db.categories.update(category.id!, { name: category.name.trim() })
          }
          continue
        }
        await db.exercises
          .where('categoryId')
          .equals(category.id!)
          .modify({ categoryId: canonical.id! })
        await db.categories.delete(category.id!)
      }

      const remaining = await db.categories
        .where('[userId+sortOrder]')
        .between([userId, 0], [userId, Dexie.maxKey])
        .sortBy('sortOrder')
      await Promise.all(
        remaining.map((category, index) =>
          db.categories.update(category.id!, { sortOrder: index }),
        ),
      )

      const exercises = await db.exercises.where('userId').equals(userId).toArray()
      const canonicalExerciseByKey = new Map<string, (typeof exercises)[number]>()
      const replacedExerciseIds = new Map<number, number>()

      for (const exercise of exercises) {
        const key = [
          exercise.categoryId,
          normalizeName(exercise.groupLabel),
          normalizeName(exercise.name),
        ].join(':')
        const canonical = canonicalExerciseByKey.get(key)
        if (!canonical) {
          canonicalExerciseByKey.set(key, exercise)
          continue
        }
        replacedExerciseIds.set(exercise.id!, canonical.id!)
        await db.sessionItems
          .where('exerciseId')
          .equals(exercise.id!)
          .modify({ exerciseId: canonical.id! })
        await db.exercises.delete(exercise.id!)
      }

      if (replacedExerciseIds.size === 0) return
      const templates = await db.templates.where('userId').equals(userId).toArray()
      await Promise.all(
        templates.map(async (template) => {
          const seen = new Set<number>()
          const items = template.items.flatMap((item) => {
            const exerciseId = replacedExerciseIds.get(item.exerciseId) ?? item.exerciseId
            if (seen.has(exerciseId)) return []
            seen.add(exerciseId)
            return [{ ...item, exerciseId }]
          })
          if (items.length !== template.items.length || replacedExerciseIds.size > 0) {
            await db.templates.update(template.id!, { items })
          }
        }),
      )
    },
  )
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
