import type { TrainingDB } from './database'
import { runSilently } from './silentWrites'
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
  return runSilently(db, [db.sessions], async () => {
    const raced = await db.sessions.where('date').equals(date).first()
    if (raced) return raced
    const row = { date, createdAt: now, updatedAt: now }
    const id = (await db.sessions.add(row)) as number
    return { ...row, id }
  })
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

      const uniqueCandidates: number[] = []
      for (const exerciseId of exerciseIds) {
        if (existingIds.has(exerciseId)) {
          skipped++
          continue
        }
        existingIds.add(exerciseId)
        uniqueCandidates.push(exerciseId)
      }

      if (uniqueCandidates.length > 0) {
        const exercises = await db.exercises.bulkGet(uniqueCandidates)
        const categoryIds = [
          ...new Set(
            exercises
              .filter((e): e is NonNullable<typeof e> => Boolean(e))
              .map((e) => e.categoryId),
          ),
        ]
        const categories = await db.categories.bulkGet(categoryIds)
        const categoryNameById = new Map<number, string>()
        for (const cat of categories) {
          if (cat?.id != null) categoryNameById.set(cat.id, cat.name)
        }

        const toAdd: Omit<SessionItem, 'id'>[] = []
        for (const exercise of exercises) {
          if (!exercise || exercise.id == null) {
            skipped++
            continue
          }
          toAdd.push({
            sessionId,
            exerciseId: exercise.id,
            name: exercise.name,
            categoryName: categoryNameById.get(exercise.categoryId) ?? '未分类',
            groupLabel: exercise.groupLabel,
            completed: false,
            sortOrder: sortOrder++,
          })
        }
        if (toAdd.length > 0) {
          await db.sessionItems.bulkAdd(toAdd)
          added = toAdd.length
        }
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
  await db.transaction('rw', db.sessionItems, db.sessions, async () => {
    const item = await db.sessionItems.get(itemId)
    if (!item) return
    await db.sessionItems.update(itemId, { completed })
    await db.sessions.update(item.sessionId, { updatedAt: Date.now() })
  })
}

export async function setItemNote(
  db: TrainingDB,
  itemId: number,
  note: string | undefined,
): Promise<void> {
  await db.transaction('rw', db.sessionItems, db.sessions, async () => {
    const item = await db.sessionItems.get(itemId)
    if (!item) return
    await db.sessionItems.update(itemId, {
      note: note?.trim() ? note.trim() : undefined,
    })
    await db.sessions.update(item.sessionId, { updatedAt: Date.now() })
  })
}

export async function deleteItem(db: TrainingDB, itemId: number): Promise<void> {
  await db.transaction('rw', db.sessionItems, db.sessions, async () => {
    const item = await db.sessionItems.get(itemId)
    if (!item) return
    await db.sessionItems.delete(itemId)
    await db.sessions.update(item.sessionId, { updatedAt: Date.now() })
  })
}

/** Puts a deleted row back, preserving its sortOrder and note. Used by the
 *  optimistic-delete Undo in TodayView. */
export async function restoreItem(
  db: TrainingDB,
  item: SessionItem,
): Promise<void> {
  if (item.id == null) return
  await db.transaction('rw', db.sessionItems, db.sessions, async () => {
    // The day itself may be gone by now (cleared, or replaced by a pull); an
    // item without a session would be invisible and could never be removed.
    if (!(await db.sessions.get(item.sessionId))) {
      throw new Error('这一天的训练已不存在，无法撤销')
    }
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
    const found = await db.sessionItems.bulkGet(itemIds)
    const sessionIds = new Set<number>()
    const toDelete: number[] = []
    for (const item of found) {
      if (!item || item.id == null) continue
      sessionIds.add(item.sessionId)
      toDelete.push(item.id)
    }
    if (toDelete.length > 0) {
      await db.sessionItems.bulkDelete(toDelete)
      const now = Date.now()
      await Promise.all(
        [...sessionIds].map((sid) => db.sessions.update(sid, { updatedAt: now })),
      )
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

/**
 * Returns the most recent non-empty note recorded for each exercise in
 * sessions strictly before `beforeDate`, used as a progressive-overload hint.
 */
export async function getLatestNotesByExercise(
  db: TrainingDB,
  exerciseIds: number[],
  beforeDate: string,
): Promise<Record<number, string>> {
  const uniqueIds = [...new Set(exerciseIds)]
  if (uniqueIds.length === 0) return {}

  const noted = (
    await db.sessionItems.where('exerciseId').anyOf(uniqueIds).toArray()
  ).filter((item) => item.exerciseId != null && item.note?.trim())
  if (noted.length === 0) return {}

  // Only the sessions that hold a note matter, not the whole history.
  const sessions = await db.sessions.bulkGet([
    ...new Set(noted.map((item) => item.sessionId)),
  ])
  const dateBySessionId = new Map<number, string>()
  for (const session of sessions) {
    if (session?.id != null && session.date < beforeDate) {
      dateBySessionId.set(session.id, session.date)
    }
  }

  const latest = new Map<number, { date: string; note: string }>()
  for (const item of noted) {
    const date = dateBySessionId.get(item.sessionId)
    if (!date) continue
    const prev = latest.get(item.exerciseId!)
    if (!prev || date > prev.date) {
      latest.set(item.exerciseId!, { date, note: item.note!.trim() })
    }
  }

  return Object.fromEntries(
    [...latest].map(([exerciseId, entry]) => [exerciseId, entry.note]),
  )
}
