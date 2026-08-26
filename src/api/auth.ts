import { claimDbForUser, releaseDbForUser } from '../db/scopedDb'
import { resetDb } from '../db/database'
import { apiBaseUrl, apiFetch, apiUpload, setStoredToken } from './client'

export type CloudUser = {
  wechatLinked?: boolean
  id: number
  username: string
  nickname?: string | null
  avatarUrl?: string | null
  phone?: string | null
  createdAt: number
}

export function displayName(user: CloudUser): string {
  const nickname = user.nickname?.trim()
  if (nickname) return nickname
  return user.username
}

export function resolveAvatarUrl(
  url: string | null | undefined,
  cacheBust?: number,
): string | undefined {
  if (!url?.trim()) return undefined
  const trimmed = url.trim()
  if (trimmed.startsWith('http://') || trimmed.startsWith('https://')) {
    return trimmed
  }
  if (trimmed.startsWith('/')) {
    const suffix = cacheBust ? `?v=${cacheBust}` : ''
    return `${apiBaseUrl()}${trimmed}${suffix}`
  }
  return trimmed
}

export type AuthResponse = {
  token: string
  user: CloudUser
}

export function acceptAuthResponse(res: AuthResponse): void {
  setStoredToken(res.token)
  adoptUser(res.user.id)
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

export async function sendSmsCode(
  phone: string,
): Promise<{ cooldownSeconds: number }> {
  return apiFetch<{ cooldownSeconds: number }>('/api/v1/auth/sms/send', {
    method: 'POST',
    body: JSON.stringify({ phone }),
    token: null,
  })
}

export async function loginWithSms(
  phone: string,
  code: string,
): Promise<AuthResponse> {
  const res = await apiFetch<AuthResponse>('/api/v1/auth/sms/verify', {
    method: 'POST',
    body: JSON.stringify({ phone, code }),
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

export async function updateProfile(input: {
  nickname?: string
  avatarUrl?: string
}): Promise<CloudUser> {
  const res = await apiFetch<{ user: CloudUser }>('/api/v1/auth/profile', {
    method: 'PUT',
    body: JSON.stringify(input),
  })
  return res.user
}

export async function uploadAvatar(file: File): Promise<CloudUser> {
  const res = await apiUpload<{ user: CloudUser }>(
    '/api/v1/auth/profile/avatar',
    'avatar',
    file,
  )
  return res.user
}

export function logout(): void {
  setStoredToken(null)
  // Point back at the anonymous database. The signed-out user's rows stay on
  // disk under their own database and are picked up again on next sign-in.
  releaseDbForUser()
  resetDb()
}
