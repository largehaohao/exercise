import Dexie, { type EntityTable } from 'dexie'
import type {
  Category,
  Exercise,
  Session,
  SessionItem,
  Template,
  User,
} from './types'
import { seedIfEmpty } from './seed'
import { normalizeCategories } from './categoriesRepo'
import { ensureUsers } from './usersRepo'

export type Meta = { key: string; value: string }

export class TrainingDB extends Dexie {
  users!: EntityTable<User, 'id'>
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
    this.version(3)
      .stores({
        users: '++id, name, createdAt',
        categories: '++id, userId, sortOrder, name, [userId+sortOrder]',
        exercises:
          '++id, userId, categoryId, groupLabel, sortOrder, name, [userId+categoryId]',
        sessions: '++id, userId, date, updatedAt, &[userId+date]',
        sessionItems: '++id, sessionId, exerciseId, sortOrder',
        templates: '++id, userId, name, createdAt, [userId+name]',
        meta: '&key',
      })
      .upgrade(async (tx) => {
        const userId = (await tx.table('users').add({
          name: '默认用户',
          createdAt: Date.now(),
        })) as number
        await tx.table('meta').put({
          key: 'current-user-id',
          value: String(userId),
        })
        for (const table of ['categories', 'exercises', 'sessions', 'templates']) {
          await tx.table(table).toCollection().modify({ userId })
        }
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
  await ensureUsers(db)
  await seedIfEmpty(db)
  await normalizeCategories(db)
}
