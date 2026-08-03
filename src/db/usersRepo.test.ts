import { describe, it, expect, beforeEach, afterEach } from 'vitest'
import { openTestDb } from './testHelpers'
import type { TrainingDB } from './database'
import * as categoriesRepo from './categoriesRepo'
import * as sessionsRepo from './sessionsRepo'
import {
  createUser,
  getActiveUserId,
  listUsers,
  setActiveUserId,
} from './usersRepo'
import { seedIfEmpty } from './seed'

describe('usersRepo', () => {
  let db: TrainingDB

  beforeEach(async () => {
    db = await openTestDb('test-users-repo')
  })

  afterEach(async () => {
    await db.close()
  })

  it('creates a default user on first open', async () => {
    const users = await listUsers(db)
    expect(users).toHaveLength(1)
    expect(users[0].name).toBe('默认用户')
    expect(await getActiveUserId(db)).toBe(users[0].id)
  })

  it('isolates training data per user', async () => {
    const defaultUserId = await getActiveUserId(db)
    const catId = await categoriesRepo.createCategory(db, { name: '核心' })
    await sessionsRepo.getOrCreateSession(db, '2026-07-29')

    const secondUserId = await createUser(db, '家人')
    await setActiveUserId(db, secondUserId)
    await seedIfEmpty(db)

    expect(await categoriesRepo.listCategories(db)).not.toEqual(
      expect.arrayContaining([expect.objectContaining({ id: catId })]),
    )
    expect(await db.sessions.where('userId').equals(secondUserId).count()).toBe(0)

    await setActiveUserId(db, defaultUserId)
    expect(await categoriesRepo.listCategories(db)).toEqual(
      expect.arrayContaining([expect.objectContaining({ id: catId, name: '核心' })]),
    )
    expect(await db.sessions.where('userId').equals(defaultUserId).count()).toBe(1)
  })

  it('allows the same date for different users', async () => {
    await sessionsRepo.getOrCreateSession(db, '2026-07-29')
    const secondUserId = await createUser(db, '家人')
    await setActiveUserId(db, secondUserId)
    await sessionsRepo.getOrCreateSession(db, '2026-07-29')

    expect(await db.sessions.count()).toBe(2)
  })
})
