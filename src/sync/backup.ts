import { ANON_DB_NAME } from '../db/scopedDb'
import { createDb, type TrainingDB } from '../db/database'
import { exportSnapshot, importSnapshot } from './snapshot'
import { SEED_CATALOG } from '../db/seed-catalog'
import { todayYmd } from '../lib/dates'
import type { TrainingSnapshotData } from './types'

const SNAPSHOT_KEYS = [
  'categories',
  'exercises',
  'sessions',
  'sessionItems',
  'templates',
] as const

function seedExerciseCount(): number {
  return SEED_CATALOG.reduce(
    (n, cat) =>
      n + Object.values(cat.groups).reduce((m, names) => m + names.length, 0),
    0,
  )
}

/** A backup is meaningful when it contains user-created training content. */
export function hasMeaningfulData(data: TrainingSnapshotData): boolean {
  if (data.sessionItems.length > 0 || data.templates.length > 0) return true
  if (data.categories.length === 0 && data.exercises.length === 0) return false
  const seedNames = new Set(SEED_CATALOG.map((c) => c.name))
  if (data.categories.some((c) => !seedNames.has(c.name))) return true
  if (data.categories.length !== SEED_CATALOG.length) return true
  if (data.exercises.length !== seedExerciseCount()) return true
  return false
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
  let value: unknown
  try {
    value = JSON.parse(raw)
  } catch {
    throw new Error('备份格式无效')
  }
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
  anchor.download = `daily-training-backup-${todayYmd()}.json`
  document.body.appendChild(anchor)
  anchor.click()
  anchor.remove()
  // Safari reads the blob after click() returns.
  setTimeout(() => URL.revokeObjectURL(url), 10_000)
}
