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
import { isSilentWrite, runSilently } from './silentWrites'

type Meta = { key: string; value: string }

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
const syncBumpTimers = new WeakMap<TrainingDB, ReturnType<typeof setTimeout>>()
const localEditCounts = new WeakMap<TrainingDB, number>()

export const META_SYNC_UPDATED_AT = 'syncUpdatedAt'

/**
 * Number of user edits this tab has made to `db`. The persisted clock is
 * written on a short debounce, so a sync that needs to know "did anything
 * change since I started?" compares this instead.
 */
export function localEditCount(db: TrainingDB): number {
  return localEditCounts.get(db) ?? 0
}

/**
 * Advances the sync clock to now, and always past its previous value: with a
 * device clock running behind the cloud's, a plain `Date.now()` would make a
 * fresh edit look older than the snapshot it was made on top of.
 */
export async function advanceSyncClock(db: TrainingDB): Promise<number> {
  return db.transaction('rw', db.meta, async () => {
    const row = await db.meta.get(META_SYNC_UPDATED_AT)
    const previous = Number(row?.value ?? 0) || 0
    const next = Math.max(Date.now(), previous + 1)
    await db.meta.put({ key: META_SYNC_UPDATED_AT, value: String(next) })
    return next
  })
}

function scheduleSyncBump(db: TrainingDB): void {
  localEditCounts.set(db, localEditCount(db) + 1)
  const existing = syncBumpTimers.get(db)
  if (existing) clearTimeout(existing)
  syncBumpTimers.set(
    db,
    setTimeout(() => {
      syncBumpTimers.delete(db)
      // The handle may have been closed by an account switch in the meantime.
      advanceSyncClock(db).catch((err: unknown) => {
        console.warn('记录同步时间失败', err)
      })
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
  await advanceSyncClock(db)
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
    table.hook('creating', (_key, _obj, tx) => {
      if (!isSilentWrite(tx)) scheduleSyncBump(db)
    })
    table.hook('updating', (_mods, _key, _obj, tx) => {
      if (!isSilentWrite(tx)) scheduleSyncBump(db)
    })
    table.hook('deleting', (_key, _obj, tx) => {
      if (!isSilentWrite(tx)) scheduleSyncBump(db)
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

const readyDbs = new WeakMap<TrainingDB, Promise<void>>()

/** Forget that `db` was prepared, e.g. after its contents were replaced. */
export function invalidateDbReady(db: TrainingDB): void {
  readyDbs.delete(db)
}

/**
 * Opens the database and prepares it once per handle. Every sync calls this,
 * so repeating the full-table seed check and normalisation each time would
 * cost a complete library scan per edit.
 */
export function ensureDbReady(db: TrainingDB = getDb()): Promise<void> {
  const inFlight = readyDbs.get(db)
  if (inFlight) return inFlight
  const ready = prepareDb(db)
  readyDbs.set(db, ready)
  ready.catch(() => {
    if (readyDbs.get(db) === ready) readyDbs.delete(db)
  })
  return ready
}

async function prepareDb(db: TrainingDB): Promise<void> {
  await db.open()
  installSyncBumpHooks(db)
  // Seeding and normalisation are setup, not user edits. Bumping the sync
  // clock for them makes a brand-new account database look newer than the
  // cloud, so its first sync would push the bare seed catalog over the
  // user's real data instead of pulling it down.
  await runSilently(db, db.tables, async () => {
    await seedIfEmpty(db)
    await normalizeCategories(db)
  })
}
