import type { TrainingDB } from './database'
import type { Exercise } from './types'
import { getActiveUserId } from './usersRepo'

export async function listExercisesByCategory(
  db: TrainingDB,
  categoryId: number,
): Promise<Exercise[]> {
  const userId = await getActiveUserId(db)
  const rows = await db.exercises
    .where('[userId+categoryId]')
    .equals([userId, categoryId])
    .sortBy('sortOrder')
  return rows
}

export async function createExercise(
  db: TrainingDB,
  input: {
    categoryId: number
    name: string
    groupLabel: string
    note?: string
  },
): Promise<number> {
  const userId = await getActiveUserId(db)
  const siblings = await db.exercises
    .where('[userId+categoryId]')
    .equals([userId, input.categoryId])
    .toArray()
  const sortOrder =
    siblings.reduce((m, e) => Math.max(m, e.sortOrder), -1) + 1
  const id = await db.exercises.add({
    userId,
    categoryId: input.categoryId,
    name: input.name.trim(),
    groupLabel: input.groupLabel.trim(),
    note: input.note?.trim() || undefined,
    sortOrder,
  })
  return id as number
}

export async function updateExercise(
  db: TrainingDB,
  id: number,
  patch: Partial<Pick<Exercise, 'name' | 'groupLabel' | 'note' | 'sortOrder'>>,
): Promise<void> {
  const next: Record<string, unknown> = { ...patch }
  if (typeof patch.name === 'string') next.name = patch.name.trim()
  if (typeof patch.groupLabel === 'string') next.groupLabel = patch.groupLabel.trim()
  if (patch.note !== undefined) next.note = patch.note?.trim() || undefined
  await db.exercises.update(id, next)
}

export async function deleteExercise(db: TrainingDB, id: number): Promise<void> {
  await db.exercises.delete(id)
}
