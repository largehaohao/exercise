import { claimDbForUser, releaseDbForUser } from '../db/scopedDb'
import { resetDb } from '../db/database'
import { apiFetch, setStoredToken } from './client'

export type CloudUser = {
  id: number
  username: string
  createdAt: number
}

export type AuthResponse = {
  token: string
  user: CloudUser
}

export async function register(
  username: string,
  password: string,
): Promise<AuthResponse> {
  const res = await apiFetch<AuthResponse>('/api/v1/auth/register', {
    method: 'POST',
    body: JSON.stringify({ username, password }),
    token: null,
  })
  setStoredToken(res.token)
  adoptUser(res.user.id)
  return res
}

export async function login(
  username: string,
  password: string,
): Promise<AuthResponse> {
  const res = await apiFetch<AuthResponse>('/api/v1/auth/login', {
    method: 'POST',
    body: JSON.stringify({ username, password }),
    token: null,
  })
  setStoredToken(res.token)
  adoptUser(res.user.id)
  return res
}

/** Switch the local store over to this account's own database. */
function adoptUser(userId: number): void {
  claimDbForUser(userId)
  resetDb()
}

export async function fetchMe(): Promise<CloudUser> {
  const res = await apiFetch<{ user: CloudUser }>('/api/v1/auth/me')
  return res.user
}

export function logout(): void {
  setStoredToken(null)
  // Point back at the anonymous database. The signed-out user's rows stay on
  // disk under their own database and are picked up again on next sign-in.
  releaseDbForUser()
  resetDb()
}
