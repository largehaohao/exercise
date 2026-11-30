import Dexie, { type EntityTable } from 'dexie'
import type {
  Category,
  Exercise,
  Session,
  SessionItem,
  Template,
} from './types'
import { seedIfEmpty } from './seed'
import { normalizeCategories } from './categoriesRepo'
import { activeDbName } from './scopedDb'
import { notifyLocalDataChanged } from './changeNotifier'

export type Meta = { key: string; value: string }

export class TrainingDB extends Dexie {
  categories!: EntityTable<Category, 'id'>
  exercises!: EntityTable<Exercise, 'id'>
  sessions!: EntityTable<Session, 'id'>
  sessionItems!: EntityTable<SessionItem, 'id'>
  templates!: EntityTable<Template, 'id'>
  meta!: EntityTable<Meta, 'key'>

  constructor(name = 'daily-training') {
    super(name)
    this.version(1).stores({
      categories: '++id, sortOrder, name',
      exercises: '++id, categoryId, groupLabel, sortOrder, name',
      sessions: '++id, &date, updatedAt',
      sessionItems: '++id, sessionId, exerciseId, sortOrder',
      templates: '++id, name, createdAt',
    })
    this.version(2).stores({
      categories: '++id, sortOrder, name',
      exercises: '++id, categoryId, groupLabel, sortOrder, name',
      sessions: '++id, &date, updatedAt',
      sessionItems: '++id, sessionId, exerciseId, sortOrder',
      templates: '++id, name, createdAt',
      meta: '&key',
    })
  }
}

export function createDb(name?: string): TrainingDB {
  return new TrainingDB(name)
}

let singleton: TrainingDB | null = null
const syncBumpDbs = new WeakSet<TrainingDB>()
let suppressSyncBump = false
const syncBumpTimers = new WeakMap<TrainingDB, ReturnType<typeof setTimeout>>()

/** Suppress sync clock bumps (e.g. while importing a remote snapshot). */
export function withSyncBumpSuppressed<T>(fn: () => Promise<T>): Promise<T> {
  suppressSyncBump = true
  return fn().finally(() => {
    suppressSyncBump = false
  })
}

function scheduleSyncBump(db: TrainingDB): void {
  if (suppressSyncBump) return
  const existing = syncBumpTimers.get(db)
  if (existing) clearTimeout(existing)
  syncBumpTimers.set(
    db,
    setTimeout(() => {
      syncBumpTimers.delete(db)
      void db.meta.put({ key: 'syncUpdatedAt', value: String(Date.now()) })
    }, 50),
  )
  // Let auto-sync react to the edit directly instead of polling for it.
  notifyLocalDataChanged()
}

/** Flush any debounced sync clock write so sync reads the latest timestamp. */
export async function flushPendingSyncBump(db: TrainingDB): Promise<void> {
  const existing = syncBumpTimers.get(db)
  if (!existing) return
  clearTimeout(existing)
  syncBumpTimers.delete(db)
  await db.meta.put({ key: 'syncUpdatedAt', value: String(Date.now()) })
}

function installSyncBumpHooks(db: TrainingDB): void {
  if (syncBumpDbs.has(db)) return
  syncBumpDbs.add(db)
  const tables = [
    db.categories,
    db.exercises,
    db.sessions,
    db.sessionItems,
    db.templates,
  ] as const
  for (const table of tables) {
    table.hook('creating', () => {
      scheduleSyncBump(db)
    })
    table.hook('updating', () => {
      scheduleSyncBump(db)
    })
    table.hook('deleting', () => {
      scheduleSyncBump(db)
    })
  }
}

let singletonName: string | null = null

/**
 * The database for the currently signed-in account (or the anonymous one).
 *
 * The name is re-checked on every call so that claiming/releasing a user
 * swaps the underlying store rather than handing back the previous
 * account's rows.
 */
export function getDb(): TrainingDB {
  const name = activeDbName()
  if (!singleton || singletonName !== name) {
    singleton?.close()
    singleton = createDb(name)
    singletonName = name
  }
  return singleton
}

/** Close the active handle so the next getDb() opens the current user's. */
export function resetDb(): void {
  singleton?.close()
  singleton = null
  singletonName = null
}

export async function ensureDbReady(db: TrainingDB = getDb()): Promise<void> {
  await db.open()
  installSyncBumpHooks(db)
  // Seeding and normalisation are setup, not user edits. Bumping the sync
  // clock for them makes a brand-new account database look newer than the
  // cloud, so its first sync would push the bare seed catalog over the
  // user's real data instead of pulling it down.
  await withSyncBumpSuppressed(async () => {
    await seedIfEmpty(db)
    await normalizeCategories(db)
  })
}
