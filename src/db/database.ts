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

export function getDb(): TrainingDB {
  if (!singleton) singleton = createDb()
  return singleton
}

export async function ensureDbReady(db: TrainingDB = getDb()): Promise<void> {
  await db.open()
  installSyncBumpHooks(db)
  await seedIfEmpty(db)
  await normalizeCategories(db)
}
