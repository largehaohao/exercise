import { createDb, type TrainingDB } from './database'
import { ensureUsers } from './usersRepo'

export async function openTestDb(name: string): Promise<TrainingDB> {
  const db = createDb(name)
  await db.delete()
  await db.open()
  await ensureUsers(db)
  return db
}
