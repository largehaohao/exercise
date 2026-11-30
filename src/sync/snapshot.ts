import {
  flushPendingSyncBump,
  withSyncBumpSuppressed,
  type TrainingDB,
} from '../db/database'
import { LIBRARY_FROM_SNAPSHOT, SEED_FLAG } from '../db/seed'
import type { TrainingSnapshotData } from './types'

const META_UPDATED_AT = 'syncUpdatedAt'

export async function getLocalUpdatedAt(db: TrainingDB): Promise<number> {
  await flushPendingSyncBump(db)
  const row = await db.meta.get(META_UPDATED_AT)
  const n = row ? Number(row.value) : 0
  return Number.isFinite(n) ? n : 0
}

export async function setLocalUpdatedAt(
  db: TrainingDB,
  updatedAt: number,
): Promise<void> {
  await db.meta.put({ key: META_UPDATED_AT, value: String(updatedAt) })
}

export async function bumpLocalUpdatedAt(db: TrainingDB): Promise<number> {
  const next = Date.now()
  await setLocalUpdatedAt(db, next)
  return next
}

export async function exportSnapshot(
  db: TrainingDB,
): Promise<TrainingSnapshotData> {
  const [categories, exercises, sessions, sessionItems, templates] =
    await Promise.all([
      db.categories.toArray(),
      db.exercises.toArray(),
      db.sessions.toArray(),
      db.sessionItems.toArray(),
      db.templates.toArray(),
    ])
  return { categories, exercises, sessions, sessionItems, templates }
}

export async function importSnapshot(
  db: TrainingDB,
  data: TrainingSnapshotData,
  updatedAt: number,
): Promise<void> {
  await withSyncBumpSuppressed(async () => {
    await db.transaction(
      'rw',
      [
        db.categories,
        db.exercises,
        db.sessions,
        db.sessionItems,
        db.templates,
        db.meta,
      ],
      async () => {
        await Promise.all([
          db.sessionItems.clear(),
          db.sessions.clear(),
          db.templates.clear(),
          db.exercises.clear(),
          db.categories.clear(),
        ])
        if (data.categories.length) await db.categories.bulkAdd(data.categories)
        if (data.exercises.length) await db.exercises.bulkAdd(data.exercises)
        if (data.sessions.length) await db.sessions.bulkAdd(data.sessions)
        if (data.sessionItems.length)
          await db.sessionItems.bulkAdd(data.sessionItems)
        if (data.templates.length) await db.templates.bulkAdd(data.templates)
        await db.meta.put({ key: META_UPDATED_AT, value: String(updatedAt) })
        await db.meta.put({ key: SEED_FLAG, value: '1' })
        await db.meta.put({ key: LIBRARY_FROM_SNAPSHOT, value: '1' })
      },
    )
  })
}

/** Push local if newer/equal; pull remote if remote newer; handle 409 via caller. */
export type SyncPlan =
  | { action: 'noop' }
  | { action: 'push'; localUpdatedAt: number }
  | { action: 'pull'; remoteUpdatedAt: number }
  | { action: 'push-first'; localUpdatedAt: number }

export function planSync(
  localUpdatedAt: number,
  remoteUpdatedAt: number,
  remoteHasData: boolean,
): SyncPlan {
  if (!remoteHasData) {
    if (localUpdatedAt > 0) return { action: 'push', localUpdatedAt }
    return { action: 'noop' }
  }
  if (localUpdatedAt === 0) return { action: 'pull', remoteUpdatedAt }
  if (localUpdatedAt > remoteUpdatedAt)
    return { action: 'push', localUpdatedAt }
  if (localUpdatedAt < remoteUpdatedAt)
    return { action: 'pull', remoteUpdatedAt }
  return { action: 'noop' }
}
