import { apiFetch, apiRequest, ApiError } from './client'
import type { TrainingSnapshotData } from '../sync/types'

type SyncSnapshot = {
  updatedAt: number
  data: TrainingSnapshotData | null
  notModified?: boolean
}

type PutSyncResult =
  | { ok: true; snapshot: SyncSnapshot }
  | { ok: false; conflict: true; snapshot: SyncSnapshot }

export async function getSync(ifNoneMatchUpdatedAt?: number): Promise<SyncSnapshot> {
  if (!ifNoneMatchUpdatedAt || ifNoneMatchUpdatedAt <= 0) {
    return apiFetch<SyncSnapshot>('/api/v1/sync')
  }
  const { status, body } = await apiRequest('/api/v1/sync', {
    headers: { 'If-None-Match': `"${ifNoneMatchUpdatedAt}"` },
  })
  if (status === 304) {
    return { updatedAt: ifNoneMatchUpdatedAt, data: null, notModified: true }
  }
  return body as SyncSnapshot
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
