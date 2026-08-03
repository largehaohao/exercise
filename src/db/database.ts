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

export function getDb(): TrainingDB {
  if (!singleton) singleton = createDb()
  return singleton
}

export async function ensureDbReady(db: TrainingDB = getDb()): Promise<void> {
  await db.open()
  await seedIfEmpty(db)
  await normalizeCategories(db)
}
