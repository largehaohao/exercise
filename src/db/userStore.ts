import type { UserProfile } from './types'

const USERS_KEY = 'daily-training-users'
const ACTIVE_USER_KEY = 'daily-training-active-user'
const AUTH_USER_KEY = 'daily-training-auth-user'
const DEFAULT_USER_ID = 'default'

type UserStoreState = {
  users: UserProfile[]
  activeUserId: string
}

let memoryUsers: UserProfile[] = []
let memoryActiveUserId: string | undefined
let memoryAuthUserId: string | undefined

function storage(): Storage | null {
  if (typeof window === 'undefined') return null
  try {
    return window.localStorage
  } catch {
    return null
  }
}

function readUsers(): UserProfile[] {
  const store = storage()
  if (!store) return memoryUsers
  const raw = store.getItem(USERS_KEY)
  if (!raw) return []
  try {
    const parsed = JSON.parse(raw) as unknown
    if (!Array.isArray(parsed)) return []
    return parsed.filter(
      (user): user is UserProfile =>
        typeof user === 'object' &&
        user !== null &&
        typeof (user as UserProfile).id === 'string' &&
        typeof (user as UserProfile).name === 'string' &&
        typeof (user as UserProfile).createdAt === 'number',
    )
  } catch {
    return []
  }
}

function writeUsers(users: UserProfile[]): void {
  const store = storage()
  if (!store) {
    memoryUsers = users
    return
  }
  store.setItem(USERS_KEY, JSON.stringify(users))
}

function normalizeName(name: string): string {
  return name.trim().toLocaleLowerCase('zh-CN')
}

function assertNameAvailable(
  name: string,
  users: UserProfile[],
  exceptId?: string,
): string {
  const trimmed = name.trim()
  if (!trimmed) throw new Error('用户名称不能为空')
  if (trimmed.length > 30) throw new Error('用户名称不能超过 30 个字符')
  const normalized = normalizeName(trimmed)
  if (users.some((user) => user.id !== exceptId && normalizeName(user.name) === normalized)) {
    throw new Error('已存在同名用户')
  }
  return trimmed
}

function validatePassword(password: string): string {
  if (password.length < 6) throw new Error('密码至少需要 6 位')
  if (password.length > 128) throw new Error('密码不能超过 128 位')
  return password
}

function getCrypto(): Crypto {
  const cryptoApi = globalThis.crypto
  if (!cryptoApi?.subtle || !cryptoApi.getRandomValues) {
    throw new Error('当前环境不支持本地密码加密')
  }
  return cryptoApi
}

function encodeBytes(bytes: Uint8Array): string {
  let binary = ''
  for (const byte of bytes) binary += String.fromCharCode(byte)
  return btoa(binary)
}

function decodeBytes(value: string): Uint8Array {
  const binary = atob(value)
  return Uint8Array.from(binary, (char) => char.charCodeAt(0))
}

async function passwordDigest(password: string, salt: Uint8Array): Promise<string> {
  const data = new Uint8Array(salt.length + new TextEncoder().encode(password).length)
  data.set(salt)
  data.set(new TextEncoder().encode(password), salt.length)
  const digest = await getCrypto().subtle.digest('SHA-256', data)
  return encodeBytes(new Uint8Array(digest))
}

async function makePasswordFields(password: string): Promise<Pick<UserProfile, 'passwordHash' | 'passwordSalt'>> {
  const salt = getCrypto().getRandomValues(new Uint8Array(16))
  return {
    passwordSalt: encodeBytes(salt),
    passwordHash: await passwordDigest(validatePassword(password), salt),
  }
}

function createId(): string {
  const random = Math.random().toString(36).slice(2, 8)
  return `user-${Date.now().toString(36)}-${random}`
}

export function ensureUserStore(): UserStoreState {
  let users = readUsers()
  if (users.length === 0) {
    users = [{ id: DEFAULT_USER_ID, name: '我的训练', createdAt: Date.now() }]
    writeUsers(users)
  }
  const store = storage()
  const storedActive = store?.getItem(ACTIVE_USER_KEY) ?? memoryActiveUserId
  const activeUserId = users.some((user) => user.id === storedActive)
    ? storedActive!
    : users[0].id
  if (store) store.setItem(ACTIVE_USER_KEY, activeUserId)
  else memoryActiveUserId = activeUserId
  return { users, activeUserId }
}

export function listUsers(): UserProfile[] {
  return ensureUserStore().users
}

export function setActiveUser(userId: string): void {
  const users = ensureUserStore().users
  if (!users.some((user) => user.id === userId)) throw new Error('用户不存在')
  const store = storage()
  if (store) store.setItem(ACTIVE_USER_KEY, userId)
  else memoryActiveUserId = userId
}

export function getAuthenticatedUserId(): string | null {
  const userId = storage()?.getItem(AUTH_USER_KEY) ?? memoryAuthUserId ?? null
  if (!userId) return null
  return ensureUserStore().users.some((user) => user.id === userId) ? userId : null
}

export function setAuthenticatedUser(userId: string): void {
  const users = ensureUserStore().users
  if (!users.some((user) => user.id === userId)) throw new Error('用户不存在')
  const store = storage()
  if (store) store.setItem(AUTH_USER_KEY, userId)
  else memoryAuthUserId = userId
}

export function clearAuthenticatedUser(): void {
  const store = storage()
  if (store) store.removeItem(AUTH_USER_KEY)
  memoryAuthUserId = undefined
}

export async function createUser(name: string, password: string): Promise<UserProfile> {
  const users = ensureUserStore().users
  const passwordFields = await makePasswordFields(password)
  const profile: UserProfile = {
    id: createId(),
    name: assertNameAvailable(name, users),
    createdAt: Date.now(),
    ...passwordFields,
  }
  writeUsers([...users, profile])
  return profile
}

export function renameUser(userId: string, name: string): UserProfile {
  const users = ensureUserStore().users
  const current = users.find((user) => user.id === userId)
  if (!current) throw new Error('用户不存在')
  const next = { ...current, name: assertNameAvailable(name, users, userId) }
  writeUsers(users.map((user) => (user.id === userId ? next : user)))
  return next
}

export function deleteUser(userId: string): void {
  const users = ensureUserStore().users
  if (users.length <= 1) throw new Error('至少保留一个用户')
  if (!users.some((user) => user.id === userId)) throw new Error('用户不存在')
  const next = users.filter((user) => user.id !== userId)
  writeUsers(next)
  const store = storage()
  const activeUserId = store?.getItem(ACTIVE_USER_KEY) ?? memoryActiveUserId
  if (activeUserId === userId) {
    if (store) store.setItem(ACTIVE_USER_KEY, next[0].id)
    else memoryActiveUserId = next[0].id
  }
  if (getAuthenticatedUserId() === userId) clearAuthenticatedUser()
}

export async function setPassword(userId: string, password: string): Promise<void> {
  const users = ensureUserStore().users
  if (!users.some((user) => user.id === userId)) throw new Error('用户不存在')
  const passwordFields = await makePasswordFields(password)
  writeUsers(
    users.map((user) => (user.id === userId ? { ...user, ...passwordFields } : user)),
  )
}

export async function verifyPassword(userId: string, password: string): Promise<boolean> {
  const user = ensureUserStore().users.find((candidate) => candidate.id === userId)
  if (!user?.passwordHash || !user.passwordSalt) return false
  const digest = await passwordDigest(validatePassword(password), decodeBytes(user.passwordSalt))
  return digest === user.passwordHash
}

export async function loginUser(userId: string, password: string): Promise<UserProfile> {
  const user = ensureUserStore().users.find((candidate) => candidate.id === userId)
  if (!user) throw new Error('用户不存在')
  if (!user.passwordHash || !user.passwordSalt) throw new Error('该账号尚未设置密码')
  if (!(await verifyPassword(userId, password))) throw new Error('密码错误')
  setAuthenticatedUser(userId)
  return user
}

export function userDbName(userId: string): string {
  return userId === DEFAULT_USER_ID ? 'daily-training' : `daily-training-${userId}`
}

export function clearUserStore(): void {
  const store = storage()
  if (store) {
    store.removeItem(USERS_KEY)
    store.removeItem(ACTIVE_USER_KEY)
    store.removeItem(AUTH_USER_KEY)
  }
  memoryUsers = []
  memoryActiveUserId = undefined
  memoryAuthUserId = undefined
}
