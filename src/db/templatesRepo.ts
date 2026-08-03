import type { TrainingDB } from './database'
import type { Template } from './types'
import { getActiveUserId } from './usersRepo'
import {
  addExercisesToSession,
  getOrCreateSession,
  listSessionItems,
} from './sessionsRepo'

export async function listTemplates(db: TrainingDB): Promise<Template[]> {
  const userId = await getActiveUserId(db)
  return db.templates
    .where('userId')
    .equals(userId)
    .sortBy('createdAt')
    .then((rows) => rows.reverse())
}

export async function findTemplateByName(
  db: TrainingDB,
  name: string,
): Promise<Template | undefined> {
  const userId = await getActiveUserId(db)
  const trimmed = name.trim()
  const matches = await db.templates
    .where('[userId+name]')
    .equals([userId, trimmed])
    .toArray()
  if (matches.length === 0) return undefined
  return matches.sort(
    (a, b) => b.createdAt - a.createdAt || (b.id ?? 0) - (a.id ?? 0),
  )[0]
}

export async function saveSessionAsTemplate(
  db: TrainingDB,
  sessionId: number,
  name: string,
  options?: { overwrite?: boolean },
): Promise<number> {
  const userId = await getActiveUserId(db)
  const trimmed = name.trim()
  const items = await listSessionItems(db, sessionId)
  const templateItems = items
    .filter((i) => i.exerciseId != null)
    .map((i) => ({
      exerciseId: i.exerciseId!,
      nameSnapshot: i.name,
    }))

  if (options?.overwrite) {
    const existing = await findTemplateByName(db, trimmed)
    if (existing?.id != null) {
      await db.templates.update(existing.id, {
        items: templateItems,
        createdAt: Date.now(),
      })
      return existing.id
    }
  }

  const id = await db.templates.add({
    userId,
    name: trimmed,
    createdAt: Date.now(),
    items: templateItems,
  })
  return id as number
}

export async function deleteTemplate(db: TrainingDB, id: number): Promise<void> {
  await db.templates.delete(id)
}

export async function createTemplate(
  db: TrainingDB,
  input: { name: string; exerciseIds: number[] },
): Promise<number> {
  const userId = await getActiveUserId(db)
  const exercises = await db.exercises.bulkGet(input.exerciseIds)
  const items = exercises.flatMap((exercise) =>
    exercise
      ? [{ exerciseId: exercise.id!, nameSnapshot: exercise.name }]
      : [],
  )
  const id = await db.templates.add({
    userId,
    name: input.name.trim(),
    createdAt: Date.now(),
    items,
  })
  return id as number
}

export async function updateTemplate(
  db: TrainingDB,
  id: number,
  input: { name: string; exerciseIds: number[] },
): Promise<void> {
  const exercises = await db.exercises.bulkGet(input.exerciseIds)
  const items = exercises.flatMap((exercise) =>
    exercise
      ? [{ exerciseId: exercise.id!, nameSnapshot: exercise.name }]
      : [],
  )
  await db.templates.update(id, { name: input.name.trim(), items })
}

async function clearSessionItems(db: TrainingDB, sessionId: number): Promise<void> {
  await db.sessionItems.where('sessionId').equals(sessionId).delete()
  await db.sessions.update(sessionId, { updatedAt: Date.now() })
}

export async function applyTemplate(
  db: TrainingDB,
  templateId: number,
  targetDate: string,
  mode: 'overwrite' | 'append',
): Promise<{ added: number; skippedMissing: number; notice?: string }> {
  const template = await db.templates.get(templateId)
  if (!template) throw new Error('模板不存在')
  const session = await getOrCreateSession(db, targetDate)
  if (mode === 'overwrite') await clearSessionItems(db, session.id!)

  const liveIds: number[] = []
  let skippedMissing = 0
  for (const item of template.items) {
    const ex = await db.exercises.get(item.exerciseId)
    if (!ex) skippedMissing++
    else liveIds.push(item.exerciseId)
  }
  const { added } = await addExercisesToSession(db, session.id!, liveIds)
  const notice =
    skippedMissing > 0 ? `已跳过 ${skippedMissing} 个已删除动作` : undefined
  return { added, skippedMissing, notice }
}

export async function copySessionToDate(
  db: TrainingDB,
  sourceDate: string,
  targetDate: string,
  mode: 'overwrite' | 'append',
): Promise<{ added: number }> {
  if (sourceDate === targetDate) return { added: 0 }
  const userId = await getActiveUserId(db)
  const source = await db.sessions.where('[userId+date]').equals([userId, sourceDate]).first()
  if (!source) return { added: 0 }
  const sourceItems = await listSessionItems(db, source.id!)
  const target = await getOrCreateSession(db, targetDate)
  if (mode === 'overwrite') await clearSessionItems(db, target.id!)

  const exerciseIds = sourceItems
    .map((i) => i.exerciseId)
    .filter((id): id is number => id != null)

  const { added } = await addExercisesToSession(db, target.id!, exerciseIds)

  const existing = await listSessionItems(db, target.id!)
  const existingKeys = new Set(existing.map((i) => i.exerciseId ?? `name:${i.name}`))
  let sortOrder = existing.reduce((m, i) => Math.max(m, i.sortOrder), -1) + 1
  let snapshotAdded = 0
  for (const item of sourceItems) {
    if (item.exerciseId != null) continue
    const key = `name:${item.name}`
    if (existingKeys.has(key)) continue
    await db.sessionItems.add({
      sessionId: target.id!,
      exerciseId: null,
      name: item.name,
      categoryName: item.categoryName,
      groupLabel: item.groupLabel,
      completed: false,
      sortOrder: sortOrder++,
    })
    snapshotAdded++
  }
  return { added: added + snapshotAdded }
}
