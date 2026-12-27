import {
  META_SYNC_UPDATED_AT as META_UPDATED_AT,
  advanceSyncClock,
  flushPendingSyncBump,
  invalidateDbReady,
  localEditCount,
  type TrainingDB,
} from '../db/database'
import { LIBRARY_FROM_SNAPSHOT, META_SYNC_BASE, SEED_FLAG } from '../db/seed'
import { runSilently } from '../db/silentWrites'
import type { TrainingSnapshotData } from './types'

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

export function bumpLocalUpdatedAt(db: TrainingDB): Promise<number> {
  return advanceSyncClock(db)
}

/**
 * The cloud revision this database last matched, 0 for a store that has never
 * synced, or undefined for one written before the base was recorded.
 *
 * Comparing both sides against it is what tells "only I changed" apart from
 * "we both changed"; two timestamps alone cannot.
 */
export async function getSyncBase(db: TrainingDB): Promise<number | undefined> {
  const row = await db.meta.get(META_SYNC_BASE)
  if (!row) return undefined
  const n = Number(row.value)
  return Number.isFinite(n) ? n : undefined
}

export async function setSyncBase(
  db: TrainingDB,
  updatedAt: number,
): Promise<void> {
  await db.meta.put({ key: META_SYNC_BASE, value: String(updatedAt) })
}

/** Records that the cloud now holds what was exported at `updatedAt`, keeping
 *  a clock that a newer local edit has already moved past it. */
export async function markPushed(
  db: TrainingDB,
  updatedAt: number,
): Promise<void> {
  await flushPendingSyncBump(db)
  await db.transaction('rw', db.meta, async () => {
    const row = await db.meta.get(META_UPDATED_AT)
    const current = Number(row?.value ?? 0) || 0
    await setLocalUpdatedAt(db, Math.max(updatedAt, current))
    await setSyncBase(db, updatedAt)
  })
}

const dataTables = (db: TrainingDB) => [
  db.categories,
  db.exercises,
  db.sessions,
  db.sessionItems,
  db.templates,
]

/** Reads all tables in one transaction so the copy is of a single moment. */
export async function exportSnapshot(
  db: TrainingDB,
): Promise<TrainingSnapshotData> {
  return db.transaction('r', dataTables(db), async () => {
    const [categories, exercises, sessions, sessionItems, templates] =
      await Promise.all([
        db.categories.toArray(),
        db.exercises.toArray(),
        db.sessions.toArray(),
        db.sessionItems.toArray(),
        db.templates.toArray(),
      ])
    return { categories, exercises, sessions, sessionItems, templates }
  })
}

type LocalRevision = { updatedAt: number; edits: number }

/** Identifies the local state a sync decision was based on. */
export async function readLocalRevision(db: TrainingDB): Promise<LocalRevision> {
  const updatedAt = await getLocalUpdatedAt(db)
  return { updatedAt, edits: localEditCount(db) }
}

/**
 * Replaces the local data with `data`.
 *
 * With `onlyIf`, nothing is written when the user has edited since that
 * revision was read — the check runs inside the write transaction, so an edit
 * made while the download was in flight is never overwritten. Returns whether
 * the import happened.
 */
export async function importSnapshot(
  db: TrainingDB,
  data: TrainingSnapshotData,
  updatedAt: number,
  options: { onlyIf?: LocalRevision; syncBase?: number } = {},
): Promise<boolean> {
  const { onlyIf, syncBase } = options
  const imported = await runSilently(
    db,
    [...dataTables(db), db.meta],
    async () => {
      if (onlyIf) {
        const row = await db.meta.get(META_UPDATED_AT)
        const current = Number(row?.value ?? 0) || 0
        if (
          current !== onlyIf.updatedAt ||
          localEditCount(db) !== onlyIf.edits
        ) {
          return false
        }
      }
      await Promise.all(dataTables(db).map((table) => table.clear()))
      if (data.categories.length) await db.categories.bulkAdd(data.categories)
      if (data.exercises.length) await db.exercises.bulkAdd(data.exercises)
      if (data.sessions.length) await db.sessions.bulkAdd(data.sessions)
      if (data.sessionItems.length)
        await db.sessionItems.bulkAdd(data.sessionItems)
      if (data.templates.length) await db.templates.bulkAdd(data.templates)
      await db.meta.put({ key: META_UPDATED_AT, value: String(updatedAt) })
      if (syncBase !== undefined) await setSyncBase(db, syncBase)
      await db.meta.put({ key: SEED_FLAG, value: '1' })
      await db.meta.put({ key: LIBRARY_FROM_SNAPSHOT, value: '1' })
      return true
    },
  )
  // The new rows have not been through normalisation yet.
  if (imported) invalidateDbReady(db)
  return imported
}

type SyncPlan =
  | { action: 'noop' }
  | { action: 'push'; localUpdatedAt: number }
  | { action: 'pull'; remoteUpdatedAt: number }
  | { action: 'conflict'; remoteUpdatedAt: number }

/**
 * Decides what a sync should do. Only one side changed since the last sync:
 * copy it over. Both changed: ask, never overwrite either silently.
 */
export function planSync(
  localUpdatedAt: number,
  remoteUpdatedAt: number,
  remoteHasData: boolean,
  syncBase?: number,
): SyncPlan {
  if (!remoteHasData) {
    if (localUpdatedAt > 0) return { action: 'push', localUpdatedAt }
    return { action: 'noop' }
  }
  if (syncBase !== undefined && localUpdatedAt !== remoteUpdatedAt) {
    const localChanged = localUpdatedAt !== syncBase
    const remoteChanged = remoteUpdatedAt !== syncBase
    if (localChanged && remoteChanged)
      return { action: 'conflict', remoteUpdatedAt }
    if (localChanged) return { action: 'push', localUpdatedAt }
    if (remoteChanged) return { action: 'pull', remoteUpdatedAt }
    return { action: 'noop' }
  }
  // No recorded base (data from before it existed): newer side wins.
  if (localUpdatedAt === 0) return { action: 'pull', remoteUpdatedAt }
  if (localUpdatedAt > remoteUpdatedAt)
    return { action: 'push', localUpdatedAt }
  if (localUpdatedAt < remoteUpdatedAt)
    return { action: 'pull', remoteUpdatedAt }
  return { action: 'noop' }
}
