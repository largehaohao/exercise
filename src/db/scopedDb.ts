/**
 * Chooses which IndexedDB database the app is currently working against.
 *
 * Everything used to live in one fixed database, so signing out only dropped
 * the API token — the rows stayed. The next account opened the same store,
 * saw the previous user's sessions and library, and on its first sync pushed
 * that data up as its own snapshot. The server was never at fault: every
 * snapshot query is already scoped by user_id.
 *
 * Each cloud account therefore gets its own database, and signed-out use gets
 * a separate anonymous one. Switching accounts is a matter of pointing at a
 * different database, so no user's rows are ever visible to another, and
 * logging out leaves local data on disk to be picked up on next sign-in.
 */

const ACTIVE_USER_KEY = 'daily-training-active-cloud-user'

export const ANON_DB_NAME = 'daily-training'

/** Cloud user ids are per-server, so the name only has to be stable locally. */
export function dbNameForUser(userId: number): string {
  return `daily-training-u${userId}`
}

function storage(): Storage | null {
  if (typeof window === 'undefined') return null
  try {
    return window.localStorage
  } catch {
    return null
  }
}

let memoryActiveUserId: number | null = null

export function activeUserId(): number | null {
  const store = storage()
  if (!store) return memoryActiveUserId
  const raw = store.getItem(ACTIVE_USER_KEY)
  if (!raw) return null
  const id = Number(raw)
  return Number.isFinite(id) ? id : null
}

/** Database the app should open right now. */
export function activeDbName(): string {
  const id = activeUserId()
  return id == null ? ANON_DB_NAME : dbNameForUser(id)
}

/** Point subsequent opens at this user's own database. */
export function claimDbForUser(userId: number): void {
  const store = storage()
  if (!store) {
    memoryActiveUserId = userId
    return
  }
  store.setItem(ACTIVE_USER_KEY, String(userId))
}

/** Return to the anonymous database (sign-out). Local rows are left intact. */
export function releaseDbForUser(): void {
  const store = storage()
  if (!store) {
    memoryActiveUserId = null
    return
  }
  store.removeItem(ACTIVE_USER_KEY)
}
