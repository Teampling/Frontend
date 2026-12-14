export class ApiError extends Error {
  constructor(message: string, readonly status: number, readonly code?: string) {
    super(message)
    this.name = 'ApiError'
  }
}

export type SessionTokens = { access_token: string; refresh_token: string }
const sessionKey = 'teampling-api-session'
let session: SessionTokens | null = null
let sessionGeneration = 0
try {
  const saved: unknown = JSON.parse(sessionStorage.getItem(sessionKey) ?? 'null')
  if (isSession(saved)) session = saved
} catch { /* The session can still be used in memory. */ }

const listeners = new Set<() => void>()
let renewal: { session: SessionTokens; promise: Promise<SessionTokens> } | undefined

function isSession(value: unknown): value is SessionTokens {
  return typeof value === 'object' && value !== null &&
    'access_token' in value && typeof value.access_token === 'string' &&
    'refresh_token' in value && typeof value.refresh_token === 'string'
}

export function sessionTokens() {
  return session
}

export function replaceSession(next: SessionTokens | null) {
  sessionGeneration++
  applySession(next)
}

function applySession(next: SessionTokens | null) {
  session = next
  try {
    if (next) sessionStorage.setItem(sessionKey, JSON.stringify(next))
    else sessionStorage.removeItem(sessionKey)
  } catch { /* Session remains available in this page. */ }
  listeners.forEach(listener => listener())
}

export function subscribeSession(listener: () => void) {
  listeners.add(listener)
  return () => { listeners.delete(listener) }
}

export function jsonRequest(method: string, data?: unknown): RequestInit {
  return data === undefined ? { method } : {
    method, headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(data),
  }
}

async function send(path: string, init?: RequestInit, token?: string) {
  if (!path.startsWith('/') || path.startsWith('//')) throw new Error('Invalid API path')
  const headers = new Headers(init?.headers)
  if (!headers.has('Accept')) headers.set('Accept', 'application/json')
  if (token) headers.set('Authorization', 'Bearer ' + token)
  try {
    return await fetch('/api' + path, { ...init, headers })
  } catch (error) {
    if (init?.signal?.aborted) throw error
    throw new ApiError('서버에 연결하지 못했습니다. 연결 상태를 확인하고 다시 시도하세요.', 0, 'NETWORK_ERROR')
  }
}

async function decode<T>(response: Response): Promise<T> {
  const body = await response.json().catch(() => null)
  if (!response.ok) {
    const detail = Array.isArray(body?.detail)
      ? body.detail.find((entry: { msg?: unknown }) => typeof entry?.msg === 'string')?.msg : body?.detail
    throw new ApiError(
      typeof body?.message === 'string' ? body.message : typeof detail === 'string' ? detail : `요청에 실패했습니다. (${response.status})`,
      response.status, typeof body?.code === 'string' ? body.code : undefined,
    )
  }
  if (response.status === 204) return undefined as T
  if (body === null) throw new ApiError('서버 응답을 읽을 수 없습니다.', response.status, 'INVALID_RESPONSE')
  return (typeof body === 'object' && 'data' in body ? body.data : body) as T
}

const anonymousPaths = new Set([
  '/members/login', '/members/reissue', '/members/signup', '/members/signup/verify/request', '/members/signup/verify/confirm',
  '/members/password/reset/request', '/members/password/reset/confirm',
])

function refreshSession(previous: SessionTokens): Promise<SessionTokens> {
  if (renewal?.session === previous) return renewal.promise
  const promise = (async () => {
    try {
      const next = await decode<unknown>(await send('/members/reissue', jsonRequest('POST', { refresh_token: previous.refresh_token })))
      if (!isSession(next)) throw new ApiError('인증 응답을 읽을 수 없습니다.', 502)
      if (session !== previous) throw new ApiError('세션이 변경되었습니다.', 401)
      applySession(next)
      return next
    } catch (error) {
      if (session === previous && error instanceof ApiError && [400, 401, 403].includes(error.status)) replaceSession(null)
      throw error
    } finally {
      if (renewal?.session === previous) renewal = undefined
    }
  })()
  renewal = { session: previous, promise }
  return promise
}

async function authorizedResponse(path: string, init?: RequestInit) {
  const generation = sessionGeneration
  const previous = anonymousPaths.has(path) ? null : session
  let response = await send(path, init, previous?.access_token)
  if (response.status === 401 && previous && session && generation === sessionGeneration) {
    const renewed = session !== previous ? session : await refreshSession(previous)
    if (generation !== sessionGeneration) throw new ApiError('세션이 변경되었습니다.', 401)
    response = await send(path, init, renewed.access_token)
    if (response.status === 401 && session === renewed) replaceSession(null)
  }
  if (previous && generation !== sessionGeneration && response.status !== 401) throw new ApiError('세션이 변경되었습니다.', 401)
  return response
}

export async function apiBlob(path: string, signal?: AbortSignal): Promise<Blob> {
  const response = await authorizedResponse(path, { headers: { Accept: '*/*' }, cache: 'no-store', signal })
  if (!response.ok) return decode<never>(response)
  return response.blob()
}

export async function apiRequest<T>(path: string, init?: RequestInit): Promise<T> {
  return decode<T>(await authorizedResponse(path, init))
}

export async function apiList<T>(path: string, options?: { size?: number; onPage?: (items: T[]) => void; signal?: AbortSignal }): Promise<T[]> {
  const items: T[] = []
  for (let page = 1; ; page++) {
    const result = await apiRequest<{ items: T[]; total: number }>(
      path + (path.includes('?') ? '&' : '?') + new URLSearchParams({ page: String(page), size: String(options?.size ?? 100) }),
      options?.signal ? { signal: options.signal } : undefined,
    )
    items.push(...result.items)
    if (!result.items.length || items.length >= result.total) return items
    options?.onPage?.(items.slice())
  }
}

export function isProjectAccessDenied(error: unknown) {
  return error instanceof ApiError && (error.status === 403 || error.status === 404)
}

export function isAccessFailure(error: unknown) {
  return isProjectAccessDenied(error) || (error instanceof ApiError && error.status === 401)
}

export function apiErrorMessage(error: unknown) {
  return error instanceof ApiError ? error.message : '요청을 처리하지 못했습니다. 다시 시도하세요.'
}
