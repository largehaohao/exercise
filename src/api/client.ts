const TOKEN_KEY = 'daily-training-api-token'

export function apiBaseUrl(): string {
  const fromEnv = import.meta.env.VITE_API_BASE_URL
  if (typeof fromEnv === 'string' && fromEnv.trim()) return fromEnv.replace(/\/$/, '')
  // Production (e.g. Vercel) proxies /api to the backend on the same origin.
  if (import.meta.env.PROD) return ''
  return 'http://localhost:8080'
}

export function getStoredToken(): string | null {
  try {
    return localStorage.getItem(TOKEN_KEY)
  } catch {
    return null
  }
}

export function setStoredToken(token: string | null): void {
  try {
    if (token) localStorage.setItem(TOKEN_KEY, token)
    else localStorage.removeItem(TOKEN_KEY)
  } catch {
    // ignore quota / private mode
  }
}

export class ApiError extends Error {
  status: number
  body: unknown

  constructor(message: string, status: number, body: unknown) {
    super(message)
    this.name = 'ApiError'
    this.status = status
    this.body = body
  }
}

/** Nothing came back: offline, DNS, server down, or it took too long. */
export class NetworkError extends Error {
  constructor(message = '无法连接服务器，请检查网络后重试') {
    super(message)
    this.name = 'NetworkError'
  }
}

/** A request that never settles would otherwise wedge auto-sync for good. */
const REQUEST_TIMEOUT_MS = 60_000

type ApiRequestInit = Omit<RequestInit, 'signal'> & {
  token?: string | null
  signal?: AbortSignal | null
}

function errorMessage(body: unknown, status: number): string {
  if (typeof body === 'object' && body !== null && 'error' in body) {
    const { error } = body as { error: unknown }
    if (typeof error === 'string' && error) return error
  }
  return status >= 500
    ? `服务器暂时不可用 (${status})`
    : `请求失败 (${status})`
}

/**
 * Sends one API request and parses the reply. A 304 is returned rather than
 * thrown, since callers that send a validator expect it.
 */
export async function apiRequest(
  path: string,
  options: ApiRequestInit = {},
): Promise<{ status: number; body: unknown }> {
  const { token = getStoredToken(), signal, ...init } = options
  const headers = new Headers(init.headers)
  if (!headers.has('Content-Type') && typeof init.body === 'string') {
    headers.set('Content-Type', 'application/json')
  }
  if (token) headers.set('Authorization', `Bearer ${token}`)

  const controller = new AbortController()
  const abort = () => controller.abort()
  if (signal?.aborted) abort()
  signal?.addEventListener('abort', abort)
  const timer = setTimeout(abort, REQUEST_TIMEOUT_MS)

  let status: number
  let text: string
  try {
    const res = await fetch(`${apiBaseUrl()}${path}`, {
      ...init,
      headers,
      signal: controller.signal,
    })
    status = res.status
    text = await res.text()
    if (status === 304) return { status, body: null }
    if (!res.ok) {
      const body = parseBody(text)
      throw new ApiError(errorMessage(body, status), status, body)
    }
  } catch (err) {
    if (signal?.aborted) throw err
    if (controller.signal.aborted) {
      throw new NetworkError('服务器响应超时，请稍后重试')
    }
    // fetch reports every connection failure as a TypeError whose text is
    // browser-specific English ("Failed to fetch", "Load failed").
    if (err instanceof TypeError) throw new NetworkError()
    throw err
  } finally {
    clearTimeout(timer)
    signal?.removeEventListener('abort', abort)
  }
  return { status, body: parseBody(text) }
}

function parseBody(text: string): unknown {
  if (!text) return null
  try {
    return JSON.parse(text) as unknown
  } catch {
    return text
  }
}

export async function apiFetch<T>(
  path: string,
  options: ApiRequestInit = {},
): Promise<T> {
  return (await apiRequest(path, options)).body as T
}

export async function apiUpload<T>(
  path: string,
  field: string,
  file: File,
): Promise<T> {
  const form = new FormData()
  form.append(field, file)
  return apiFetch<T>(path, { method: 'POST', body: form })
}
