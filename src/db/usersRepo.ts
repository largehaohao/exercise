import type { TrainingDB } from './database'
import type { User } from './types'

export const CURRENT_USER_KEY = 'current-user-id'
const DEFAULT_USER_NAME = '默认用户'

export async function listUsers(db: TrainingDB): Promise<User[]> {
  return db.users.orderBy('createdAt').toArray()
}

export async function getActiveUserId(db: TrainingDB): Promise<number> {
  const meta = await db.meta.get(CURRENT_USER_KEY)
  if (meta?.value) {
    const userId = Number(meta.value)
    if (await db.users.get(userId)) return userId
  }
  const first = await db.users.orderBy('createdAt').first()
  if (!first?.id) throw new Error('未配置用户')
  await db.meta.put({ key: CURRENT_USER_KEY, value: String(first.id) })
  return first.id
}

export async function setActiveUserId(db: TrainingDB, userId: number): Promise<void> {
  const user = await db.users.get(userId)
  if (!user) throw new Error('用户不存在')
  await db.meta.put({ key: CURRENT_USER_KEY, value: String(userId) })
}

export async function ensureUsers(db: TrainingDB): Promise<number> {
  const count = await db.users.count()
  if (count === 0) {
    await db.users.add({ name: DEFAULT_USER_NAME, createdAt: Date.now() })
  }
  return getActiveUserId(db)
}

export async function createUser(db: TrainingDB, name: string): Promise<number> {
  const trimmed = name.trim()
  if (!trimmed) throw new Error('用户名不能为空')
  const id = await db.users.add({ name: trimmed, createdAt: Date.now() })
  return id as number
}

export async function renameUser(
  db: TrainingDB,
  id: number,
  name: string,
): Promise<void> {
  const trimmed = name.trim()
  if (!trimmed) throw new Error('用户名不能为空')
  await db.users.update(id, { name: trimmed })
}
