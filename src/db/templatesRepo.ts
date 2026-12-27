import type { TrainingDB } from './database'
import type { SessionItem, Template } from './types'
import {
  addExercisesToSession,
  getOrCreateSession,
  listSessionItems,
} from './sessionsRepo'

export async function listTemplates(db: TrainingDB): Promise<Template[]> {
  return db.templates.orderBy('createdAt').reverse().toArray()
}

export async function findTemplateByName(
  db: TrainingDB,
  name: string,
): Promise<Template | undefined> {
  const trimmed = name.trim()
  const matches = await db.templates.where('name').equals(trimmed).toArray()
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
  const exercises = await db.exercises.bulkGet(input.exerciseIds)
  const items = exercises.flatMap((exercise) =>
    exercise
      ? [{ exerciseId: exercise.id!, nameSnapshot: exercise.name }]
      : [],
  )
  const id = await db.templates.add({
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
  const session = await getOrCreateSession(db, targetDate)
  // One transaction: overwriting clears the day first, so a failure halfway
  // must not leave the user with neither the old plan nor the new one.
  return db.transaction(
    'rw',
    [db.templates, db.exercises, db.categories, db.sessions, db.sessionItems],
    async () => {
      const template = await db.templates.get(templateId)
      if (!template) throw new Error('模板不存在')
      const exercises = await db.exercises.bulkGet(
        template.items.map((item) => item.exerciseId),
      )
      const liveIds = exercises.flatMap((exercise) =>
        exercise?.id != null ? [exercise.id] : [],
      )
      const skippedMissing = template.items.length - liveIds.length

      if (mode === 'overwrite') await clearSessionItems(db, session.id!)
      const { added } = await addExercisesToSession(db, session.id!, liveIds)
      const notice =
        skippedMissing > 0 ? `已跳过 ${skippedMissing} 个已删除动作` : undefined
      return { added, skippedMissing, notice }
    },
  )
}

export async function copySessionToDate(
  db: TrainingDB,
  sourceDate: string,
  targetDate: string,
  mode: 'overwrite' | 'append',
): Promise<{ added: number }> {
  if (sourceDate === targetDate) return { added: 0 }
  const source = await db.sessions.where('date').equals(sourceDate).first()
  if (!source) return { added: 0 }
  const target = await getOrCreateSession(db, targetDate)

  return db.transaction(
    'rw',
    [db.exercises, db.categories, db.sessions, db.sessionItems],
    async () => {
      const sourceItems = await listSessionItems(db, source.id!)
      const linkedIds = sourceItems.flatMap((item) =>
        item.exerciseId != null ? [item.exerciseId] : [],
      )
      const liveIds = new Set(
        (await db.exercises.bulkGet(linkedIds)).flatMap((exercise) =>
          exercise?.id != null ? [exercise.id] : [],
        ),
      )
      const isLive = (item: SessionItem) =>
        item.exerciseId != null && liveIds.has(item.exerciseId)

      if (mode === 'overwrite') await clearSessionItems(db, target.id!)
      const { added } = await addExercisesToSession(
        db,
        target.id!,
        sourceItems.filter(isLive).map((item) => item.exerciseId!),
      )

      // An exercise deleted from the library survives in history only as a
      // name snapshot, so carry it over by name rather than dropping it.
      const existing = await listSessionItems(db, target.id!)
      const names = new Set(existing.map((item) => item.name))
      let sortOrder =
        existing.reduce((max, item) => Math.max(max, item.sortOrder), -1) + 1
      const snapshots: Omit<SessionItem, 'id'>[] = []
      for (const item of sourceItems) {
        if (isLive(item) || names.has(item.name)) continue
        names.add(item.name)
        snapshots.push({
          sessionId: target.id!,
          exerciseId: null,
          name: item.name,
          categoryName: item.categoryName,
          groupLabel: item.groupLabel,
          completed: false,
          sortOrder: sortOrder++,
        })
      }
      if (snapshots.length > 0) await db.sessionItems.bulkAdd(snapshots)
      return { added: added + snapshots.length }
    },
  )
}
