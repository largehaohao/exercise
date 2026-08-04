import { apiFetch, ApiError } from './client'
import type { TrainingSnapshotData } from '../sync/types'

export type SyncSnapshot = {
  updatedAt: number
  data: TrainingSnapshotData | null
}

export type PutSyncResult =
  | { ok: true; snapshot: SyncSnapshot }
  | { ok: false; conflict: true; snapshot: SyncSnapshot }

export async function getSync(): Promise<SyncSnapshot> {
  return apiFetch<SyncSnapshot>('/api/v1/sync')
}

export async function putSync(
  updatedAt: number,
  data: TrainingSnapshotData,
  force = false,
): Promise<PutSyncResult> {
  try {
    const snapshot = await apiFetch<SyncSnapshot>('/api/v1/sync', {
      method: 'PUT',
      body: JSON.stringify({ updatedAt, data, force }),
    })
    return { ok: true, snapshot }
  } catch (err) {
    if (err instanceof ApiError && err.status === 409) {
      const body = err.body as { snapshot?: SyncSnapshot } | null
      if (body?.snapshot) {
        return { ok: false, conflict: true, snapshot: body.snapshot }
      }
    }
    throw err
  }
}
