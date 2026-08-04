import { beforeEach, describe, expect, it } from 'vitest'
import {
  clearUserStore,
  clearAuthenticatedUser,
  createUser,
  deleteUser,
  ensureUserStore,
  getAuthenticatedUserId,
  loginUser,
  renameUser,
  setActiveUser,
  setPassword,
  userDbName,
} from './userStore'

describe('userStore', () => {
  beforeEach(() => {
    clearUserStore()
  })

  it('creates a default user and remembers the active user', async () => {
    const initial = ensureUserStore()
    expect(initial.users).toHaveLength(1)
    expect(initial.users[0].name).toBe('我的训练')

    const second = await createUser('小明', 'password')
    setActiveUser(second.id)

    expect(ensureUserStore().activeUserId).toBe(second.id)
    expect(ensureUserStore().users.map((user) => user.name)).toEqual([
      '我的训练',
      '小明',
    ])
  })

  it('validates names and supports rename/delete', async () => {
    const first = ensureUserStore().users[0]
    const second = await createUser('小明', 'password')

    await expect(createUser(' 小明 ', 'password')).rejects.toThrow('已存在同名用户')
    expect(() => renameUser(second.id, '   ')).toThrow('用户名称不能为空')

    renameUser(second.id, '爸爸')
    expect(ensureUserStore().users[1].name).toBe('爸爸')

    deleteUser(second.id)
    expect(ensureUserStore().users.map((user) => user.id)).toEqual([first.id])
    expect(() => deleteUser(first.id)).toThrow('至少保留一个用户')
  })

  it('keeps the legacy database for the default user', () => {
    expect(userDbName('default')).toBe('daily-training')
    expect(userDbName('user-123')).toBe('daily-training-user-123')
  })

  it('hashes passwords and authenticates users locally', async () => {
    const profile = await createUser('小明', 'secret123')
    expect(profile.passwordHash).toBeTruthy()
    expect(profile.passwordSalt).toBeTruthy()
    expect(profile.passwordHash).not.toContain('secret123')

    await expect(loginUser(profile.id, 'wrongpass')).rejects.toThrow('密码错误')
    await loginUser(profile.id, 'secret123')
    expect(getAuthenticatedUserId()).toBe(profile.id)

    clearAuthenticatedUser()
    expect(getAuthenticatedUserId()).toBeNull()
  })

  it('allows a legacy user to set a password on first login', async () => {
    const legacy = ensureUserStore().users[0]
    await setPassword(legacy.id, 'legacy123')
    await loginUser(legacy.id, 'legacy123')
    expect(getAuthenticatedUserId()).toBe(legacy.id)
  })
})
