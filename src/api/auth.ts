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
  return res
}

export async function fetchMe(): Promise<CloudUser> {
  const res = await apiFetch<{ user: CloudUser }>('/api/v1/auth/me')
  return res.user
}

export function logout(): void {
  setStoredToken(null)
}
