import { getSync, putSync } from '../api/sync'
import type { TrainingDB } from '../db/database'
import {
  exportSnapshot,
  getLocalUpdatedAt,
  getSyncBase,
  importSnapshot,
  markPushed,
  planSync,
  readLocalRevision,
  setSyncBase,
} from './snapshot'

type RunSyncResult =
  | { status: 'idle' | 'pushed' | 'pulled' }
  | {
      status: 'conflict'
      remoteUpdatedAt: number
    }

export async function runSync(db: TrainingDB): Promise<RunSyncResult> {
  const local = await readLocalRevision(db)
  const base = await getSyncBase(db)
  // Asking "has the cloud moved past what I last saw?" lets the server answer
  // 304 for the common case, instead of sending the whole snapshot back every
  // time a local edit is about to be pushed.
  const known = base ?? local.updatedAt
  const remote = await getSync(known > 0 ? known : undefined)
  const remoteUpdatedAt = remote.notModified ? known : remote.updatedAt
  const plan = planSync(
    local.updatedAt,
    remoteUpdatedAt,
    remote.notModified || remote.data != null,
    base,
  )

  if (plan.action === 'noop') {
    if (base !== remoteUpdatedAt && local.updatedAt === remoteUpdatedAt) {
      await setSyncBase(db, remoteUpdatedAt)
    }
    return { status: 'idle' }
  }

  if (plan.action === 'conflict') {
    return { status: 'conflict', remoteUpdatedAt }
  }

  if (plan.action === 'pull') {
    if (!remote.data) return { status: 'idle' }
    const imported = await importSnapshot(db, remote.data, remoteUpdatedAt, {
      onlyIf: local,
      syncBase: remoteUpdatedAt,
    })
    return imported
      ? { status: 'pulled' }
      : { status: 'conflict', remoteUpdatedAt }
  }

  // Edits made during the request above belong in this push too. Taking the
  // clock before the data means anything later still counts as unsynced.
  const updatedAt = await getLocalUpdatedAt(db)
  const data = await exportSnapshot(db)
  const result = await putSync(updatedAt, data, false)
  if (!result.ok) {
    return { status: 'conflict', remoteUpdatedAt: result.snapshot.updatedAt }
  }
  await markPushed(db, result.snapshot.updatedAt)
  return { status: 'pushed' }
}

export async function resolveConflictUseCloud(db: TrainingDB): Promise<void> {
  const remote = await getSync()
  if (!remote.data) return
  await importSnapshot(db, remote.data, remote.updatedAt, {
    syncBase: remote.updatedAt,
  })
}

export async function resolveConflictOverwriteCloud(
  db: TrainingDB,
): Promise<void> {
  const updatedAt = Math.max(await getLocalUpdatedAt(db), Date.now())
  const data = await exportSnapshot(db)
  const result = await putSync(updatedAt, data, true)
  if (result.ok) await markPushed(db, result.snapshot.updatedAt)
}
