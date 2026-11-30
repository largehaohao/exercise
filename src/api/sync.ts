import { apiBaseUrl, apiFetch, ApiError, getStoredToken } from './client'
import type { TrainingSnapshotData } from '../sync/types'

export type SyncSnapshot = {
  updatedAt: number
  data: TrainingSnapshotData | null
  notModified?: boolean
}

export type PutSyncResult =
  | { ok: true; snapshot: SyncSnapshot }
  | { ok: false; conflict: true; snapshot: SyncSnapshot }

export async function getSync(ifNoneMatchUpdatedAt?: number): Promise<SyncSnapshot> {
  if (ifNoneMatchUpdatedAt && ifNoneMatchUpdatedAt > 0) {
    const headers = new Headers()
    const token = getStoredToken()
    if (token) headers.set('Authorization', `Bearer ${token}`)
    headers.set('If-None-Match', `"${ifNoneMatchUpdatedAt}"`)
    const res = await fetch(`${apiBaseUrl()}/api/v1/sync`, { headers })
    if (res.status === 304) {
      return { updatedAt: ifNoneMatchUpdatedAt, data: null, notModified: true }
    }
    const text = await res.text()
    let body: unknown = null
    if (text) {
      try {
        body = JSON.parse(text) as unknown
      } catch {
        body = text
      }
    }
    if (!res.ok) {
      const message =
        typeof body === 'object' &&
        body !== null &&
        'error' in body &&
        typeof (body as { error: unknown }).error === 'string'
          ? (body as { error: string }).error
          : `请求失败 (${res.status})`
      throw new ApiError(message, res.status, body)
    }
    return body as SyncSnapshot
  }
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
