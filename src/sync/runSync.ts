import { getSync, putSync } from '../api/sync'
import type { TrainingDB } from '../db/database'
import {
  exportSnapshot,
  getLocalUpdatedAt,
  importSnapshot,
  planSync,
  setLocalUpdatedAt,
} from './snapshot'

export type RunSyncResult =
  | { status: 'idle' | 'pushed' | 'pulled' }
  | {
      status: 'conflict'
      remoteUpdatedAt: number
    }

export async function runSync(db: TrainingDB): Promise<RunSyncResult> {
  const localUpdatedAt = await getLocalUpdatedAt(db)
  const remote = await getSync(localUpdatedAt > 0 ? localUpdatedAt : undefined)
  if (remote.notModified) return { status: 'idle' }
  const plan = planSync(
    localUpdatedAt,
    remote.updatedAt,
    remote.data != null,
  )

  if (plan.action === 'noop') return { status: 'idle' }

  if (plan.action === 'pull') {
    if (!remote.data) return { status: 'idle' }
    await importSnapshot(db, remote.data, remote.updatedAt)
    return { status: 'pulled' }
  }

  const data = await exportSnapshot(db)
  const result = await putSync(plan.localUpdatedAt, data, false)
  if (!result.ok) {
    return { status: 'conflict', remoteUpdatedAt: result.snapshot.updatedAt }
  }
  const current = await getLocalUpdatedAt(db)
  await setLocalUpdatedAt(db, Math.max(result.snapshot.updatedAt, current))
  return { status: 'pushed' }
}

export async function resolveConflictUseCloud(db: TrainingDB): Promise<void> {
  const remote = await getSync()
  if (!remote.data) return
  await importSnapshot(db, remote.data, remote.updatedAt)
}

export async function resolveConflictOverwriteCloud(
  db: TrainingDB,
): Promise<void> {
  const localUpdatedAt = Math.max(await getLocalUpdatedAt(db), Date.now())
  const data = await exportSnapshot(db)
  const result = await putSync(localUpdatedAt, data, true)
  if (result.ok) await setLocalUpdatedAt(db, result.snapshot.updatedAt)
}
