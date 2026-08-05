import { ANON_DB_NAME } from '../db/scopedDb'
import { createDb, type TrainingDB } from '../db/database'
import { exportSnapshot, importSnapshot } from './snapshot'
import type { TrainingSnapshotData } from './types'

const SNAPSHOT_KEYS = [
  'categories',
  'exercises',
  'sessions',
  'sessionItems',
  'templates',
] as const

/** A backup is meaningful when it contains user-created training content. */
export function hasMeaningfulData(data: TrainingSnapshotData): boolean {
  return data.sessionItems.length > 0 || data.templates.length > 0
}

export async function readAnonymousSnapshot(): Promise<TrainingSnapshotData> {
  const db = createDb(ANON_DB_NAME)
  await db.open()
  try {
    return await exportSnapshot(db)
  } finally {
    db.close()
  }
}

export function parseSnapshot(raw: string): TrainingSnapshotData {
  const value: unknown = JSON.parse(raw)
  if (!value || typeof value !== 'object') throw new Error('备份格式无效')
  const record = value as Record<string, unknown>
  for (const key of SNAPSHOT_KEYS) {
    if (!Array.isArray(record[key])) throw new Error('备份格式无效')
  }
  return value as TrainingSnapshotData
}

export async function restoreSnapshot(
  db: TrainingDB,
  data: TrainingSnapshotData,
): Promise<void> {
  await importSnapshot(db, data, Date.now())
}

export function downloadSnapshot(data: TrainingSnapshotData): void {
  if (typeof document === 'undefined') return
  const blob = new Blob([JSON.stringify(data, null, 2)], {
    type: 'application/json',
  })
  const url = URL.createObjectURL(blob)
  const anchor = document.createElement('a')
  anchor.href = url
  anchor.download = `daily-training-backup-${new Date().toISOString().slice(0, 10)}.json`
  anchor.click()
  URL.revokeObjectURL(url)
}
