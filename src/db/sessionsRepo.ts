import type { TrainingDB } from './database'
import { withSyncBumpSuppressed } from './database'
import type { Session, SessionItem } from './types'

export async function getOrCreateSession(
  db: TrainingDB,
  date: string,
): Promise<Session> {
  const existing = await db.sessions.where('date').equals(date).first()
  if (existing) return existing
  const now = Date.now()
  // Opening Today creates an empty row so the UI has a session id. That is
  // not a user edit — bumping the sync clock here makes a second device
  // look newer than the cloud and push a seed catalog over real data.
  const id = await withSyncBumpSuppressed(() =>
    db.transaction('rw', db.sessions, async () => {
      const raced = await db.sessions.where('date').equals(date).first()
      if (raced) return raced.id!
      return db.sessions.add({ date, createdAt: now, updatedAt: now })
    }),
  )
  return (await db.sessions.get(id))!
}

export async function listSessionItems(
  db: TrainingDB,
  sessionId: number,
): Promise<SessionItem[]> {
  return db.sessionItems.where('sessionId').equals(sessionId).sortBy('sortOrder')
}

export async function addExercisesToSession(
  db: TrainingDB,
  sessionId: number,
  exerciseIds: number[],
): Promise<{ added: number; skipped: number }> {
  let added = 0
  let skipped = 0
  await db.transaction(
    'rw',
    db.sessionItems,
    db.sessions,
    db.exercises,
    db.categories,
    async () => {
      const existing = await db.sessionItems.where('sessionId').equals(sessionId).toArray()
      const existingIds = new Set(
        existing.map((i) => i.exerciseId).filter((id): id is number => id != null),
      )
      let sortOrder =
        existing.reduce((m, i) => Math.max(m, i.sortOrder), -1) + 1

      for (const exerciseId of exerciseIds) {
        if (existingIds.has(exerciseId)) {
          skipped++
          continue
        }
        const exercise = await db.exercises.get(exerciseId)
        if (!exercise) {
          skipped++
          continue
        }
        const category = await db.categories.get(exercise.categoryId)
        await db.sessionItems.add({
          sessionId,
          exerciseId,
          name: exercise.name,
          categoryName: category?.name ?? '未分类',
          groupLabel: exercise.groupLabel,
          completed: false,
          sortOrder: sortOrder++,
        })
        existingIds.add(exerciseId)
        added++
      }
      await db.sessions.update(sessionId, { updatedAt: Date.now() })
    },
  )
  return { added, skipped }
}

export async function setItemCompleted(
  db: TrainingDB,
  itemId: number,
  completed: boolean,
): Promise<void> {
  const item = await db.sessionItems.get(itemId)
  if (!item) return
  await db.sessionItems.update(itemId, { completed })
  await db.sessions.update(item.sessionId, { updatedAt: Date.now() })
}

export async function setItemNote(
  db: TrainingDB,
  itemId: number,
  note: string | undefined,
): Promise<void> {
  const item = await db.sessionItems.get(itemId)
  if (!item) return
  await db.sessionItems.update(itemId, {
    note: note?.trim() ? note.trim() : undefined,
  })
  await db.sessions.update(item.sessionId, { updatedAt: Date.now() })
}

export async function deleteItem(db: TrainingDB, itemId: number): Promise<void> {
  const item = await db.sessionItems.get(itemId)
  if (!item) return
  await db.sessionItems.delete(itemId)
  await db.sessions.update(item.sessionId, { updatedAt: Date.now() })
}

/** Puts a deleted row back, preserving its sortOrder and note. Used by the
 *  optimistic-delete Undo in TodayView. */
export async function restoreItem(
  db: TrainingDB,
  item: SessionItem,
): Promise<void> {
  if (item.id == null) return
  await db.transaction('rw', db.sessionItems, db.sessions, async () => {
    await db.sessionItems.put({
      id: item.id,
      sessionId: item.sessionId,
      exerciseId: item.exerciseId,
      name: item.name,
      categoryName: item.categoryName,
      groupLabel: item.groupLabel,
      completed: item.completed,
      note: item.note,
      sortOrder: item.sortOrder,
    })
    await db.sessions.update(item.sessionId, { updatedAt: Date.now() })
  })
}

export async function deleteItems(
  db: TrainingDB,
  itemIds: number[],
): Promise<void> {
  if (itemIds.length === 0) return
  await db.transaction('rw', db.sessionItems, db.sessions, async () => {
    let sessionId: number | null = null
    for (const id of itemIds) {
      const item = await db.sessionItems.get(id)
      if (!item) continue
      sessionId = item.sessionId
      await db.sessionItems.delete(id)
    }
    if (sessionId != null) {
      await db.sessions.update(sessionId, { updatedAt: Date.now() })
    }
  })
}

export async function deleteSession(
  db: TrainingDB,
  sessionId: number,
): Promise<void> {
  await db.transaction('rw', db.sessionItems, db.sessions, async () => {
    await db.sessionItems.where('sessionId').equals(sessionId).delete()
    await db.sessions.delete(sessionId)
  })
}

export async function reorderItems(
  db: TrainingDB,
  sessionId: number,
  orderedItemIds: number[],
): Promise<void> {
  await db.transaction('rw', db.sessionItems, db.sessions, async () => {
    await Promise.all(
      orderedItemIds.map((id, index) =>
        db.sessionItems.update(id, { sortOrder: index }),
      ),
    )
    await db.sessions.update(sessionId, { updatedAt: Date.now() })
  })
}

export function getSessionProgress(items: SessionItem[]): {
  completed: number
  total: number
} {
  return {
    completed: items.filter((i) => i.completed).length,
    total: items.length,
  }
}
