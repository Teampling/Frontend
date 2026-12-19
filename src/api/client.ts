import { ApiError, apiErrorFromResponse, codeMessages } from './errorMessage'

export { ApiError, apiErrorFromResponse, apiErrorMessage, friendlyApiErrorMessage, polishKoreanMessage, safeKoreanMessage } from './errorMessage'

export type SessionTokens = { access_token: string }
const legacySessionKey = 'teampling-api-session'
let session: SessionTokens | null = null
let sessionGeneration = 0
try {
  // Older builds kept refresh tokens in web storage. Drop any copy left behind.
  sessionStorage.removeItem(legacySessionKey)
  localStorage.removeItem(legacySessionKey)
} catch { /* Storage can be unavailable; the session lives only in memory now. */ }

const listeners = new Set<() => void>()
let renewal: Promise<SessionTokens> | undefined

function isSession(value: unknown): value is SessionTokens {
  return typeof value === 'object' && value !== null &&
    'access_token' in value && typeof value.access_token === 'string' && value.access_token.length > 0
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
    // The refresh token lives in an HttpOnly cookie; every API call carries it.
    return await fetch('/api' + path, { ...init, headers, credentials: 'include' })
  } catch (error) {
    if (init?.signal?.aborted) throw error
    throw new ApiError(codeMessages.NETWORK_ERROR, 0, 'NETWORK_ERROR')
  }
}

async function decode<T>(response: Response): Promise<T> {
  const body = await response.json().catch(() => null)
  if (!response.ok) throw apiErrorFromResponse(response.status, body)
  if (response.status === 204) return undefined as T
  if (body === null) throw new ApiError(codeMessages.INVALID_RESPONSE, response.status, 'INVALID_RESPONSE')
  return (typeof body === 'object' && 'data' in body ? body.data : body) as T
}

const anonymousPaths = new Set([
  '/members/login', '/members/reissue', '/members/signup', '/members/signup/verify/request', '/members/signup/verify/confirm',
  '/members/password/reset/request', '/members/password/reset/confirm',
])

async function requestReissue(): Promise<SessionTokens> {
  const next = await decode<unknown>(await send('/members/reissue', { method: 'POST' }))
  if (!isSession(next)) throw new ApiError('로그인 응답을 읽을 수 없어요. 다시 로그인해 주세요.', 502)
  return { access_token: next.access_token }
}

function renewAccessToken(): Promise<SessionTokens> {
  if (renewal) return renewal
  const generation = sessionGeneration
  const run = (async () => {
    try {
      const next = await requestReissue()
      if (generation !== sessionGeneration) throw new ApiError('로그인 정보가 바뀌었어요. 다시 로그인해 주세요.', 401)
      applySession(next)
      return next
    } catch (error) {
      if (generation === sessionGeneration && session && error instanceof ApiError && [400, 401, 403].includes(error.status)) {
        replaceSession(null)
      }
      throw error
    }
  })()
  renewal = run
  const clear = () => { if (renewal === run) renewal = undefined }
  run.then(clear, clear)
  return run
}

/** Restores a session from the HttpOnly refresh cookie. A missing or expired cookie returns null quietly. */
export async function restoreSession(): Promise<SessionTokens | null> {
  try {
    return await renewAccessToken()
  } catch (error) {
    if (error instanceof ApiError && [400, 401, 403].includes(error.status)) return null
    throw error
  }
}

async function authorizedResponse(path: string, init?: RequestInit) {
  const generation = sessionGeneration
  const previous = anonymousPaths.has(path) ? null : session
  let response = await send(path, init, previous?.access_token)
  if (response.status === 401 && previous && session && generation === sessionGeneration) {
    const renewed = session !== previous ? session : await renewAccessToken()
    if (generation !== sessionGeneration) throw new ApiError('로그인 정보가 바뀌었어요. 다시 로그인해 주세요.', 401)
    response = await send(path, init, renewed.access_token)
    if (response.status === 401 && session === renewed) replaceSession(null)
  }
  if (previous && generation !== sessionGeneration && response.status !== 401) throw new ApiError('로그인 정보가 바뀌었어요. 다시 로그인해 주세요.', 401)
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
