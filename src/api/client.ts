import { localId } from '../data'
import { ApiError, apiErrorFromResponse, codeMessages } from './errorMessage'

export { ApiError, apiErrorFromResponse, apiErrorMessage, friendlyApiErrorMessage, polishKoreanMessage, safeKoreanMessage } from './errorMessage'

export type SessionTokens = { access_token: string }
export const logoutKey = 'teampling-logout-pending'
const loginKey = 'teampling-login-change'
const legacySessionKey = 'teampling-api-session'
let session: SessionTokens | null = null
let sessionGeneration = 0
let accountId: string | undefined
let withdrawal: { expired: boolean } | undefined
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
  withdrawal = undefined
  accountId = undefined
  renewal = undefined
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

function memberId(value: unknown) {
  if (!value || typeof value !== 'object' || !('id' in value) || typeof value.id !== 'string' || !value.id.trim()) {
    throw new ApiError(codeMessages.INVALID_RESPONSE, 502, 'INVALID_RESPONSE')
  }
  return value.id
}

function accountChanged() {
  return new ApiError('로그인 정보가 바뀌었어요. 다시 로그인해 주세요.', 401)
}

// Deactivation can invalidate polling before the DELETE acknowledgement arrives.
// Only defer automatic expiry; explicit replacement invalidates this operation immediately.
function expireSession() {
  if (withdrawal && !logoutPending()) withdrawal.expired = true
  else replaceSession(null)
}

function loginChange() {
  try { return localStorage.getItem(loginKey) } catch { return null }
}

function loginChannel() {
  try { return new BroadcastChannel(loginKey) } catch { return null }
}

function signalLogin() {
  try { localStorage.setItem(loginKey, localId()) } catch {
    // Storage may be readable but full. Notify active withdrawals without any identity data.
    const channel = loginChannel()
    channel?.postMessage('login')
    channel?.close()
  }
}

export async function withWithdrawal(memberId: string, remove: () => Promise<void>, onConfirmed?: () => void) {
  if (!session || accountId !== memberId || withdrawal || logoutPending()) throw accountChanged()
  const pending = { expired: false }
  const initialLogin = loginChange()
  // A new login owns the shared cookie. Retire only the deleting tab's session.
  function invalidate() {
    if (withdrawal === pending) replaceSession(null)
  }
  function checkLogin(event?: StorageEvent) {
    if ((!event || event.key === loginKey) && loginChange() !== initialLogin) invalidate()
  }
  withdrawal = pending
  const channel = loginChannel()
  if (channel) channel.onmessage = invalidate
  globalThis.addEventListener?.('storage', checkLogin)
  try {
    await remove()
    // An in-flight cookie renewal may still reveal a different member.
    if (withdrawal === pending && renewal) await renewal.catch(() => {})
    // The storage event may still be queued when the DELETE body resolves.
    checkLogin()
    if (withdrawal !== pending || logoutPending()) throw accountChanged()
    // Start logout synchronously with the final identity check.
    onConfirmed?.()
  } finally {
    channel?.close()
    globalThis.removeEventListener?.('storage', checkLogin)
    if (withdrawal === pending) {
      withdrawal = undefined
      if (pending.expired) replaceSession(null)
    }
  }
}

function renewAccessToken(): Promise<SessionTokens> {
  if (withdrawal?.expired) return Promise.reject(accountChanged())
  if (renewal) return renewal
  const generation = sessionGeneration
  const run = (async () => {
    try {
      if (logoutPending()) throw accountChanged()
      const renewing = Boolean(session)
      const expected = accountId
      if (renewing && !expected) throw accountChanged()
      const next = await requestReissue()
      if (generation !== sessionGeneration) throw accountChanged()
      if (renewing) {
        // A different tab may have replaced the cookie. Never publish an unverified
        // token or retry the original request (including writes) under that identity.
        const candidate = await decode<unknown>(await send('/members/me', { cache: 'no-store' }, next.access_token))
        if (generation !== sessionGeneration) throw accountChanged()
        if (memberId(candidate) !== expected) {
          replaceSession(null)
          throw accountChanged()
        }
      }
      if (logoutPending()) throw accountChanged()
      applySession(next)
      return next
    } catch (error) {
      if (generation === sessionGeneration && session && error instanceof ApiError && [400, 401, 403].includes(error.status)) {
        if (error.status === 401) expireSession()
        else replaceSession(null)
      }
      throw error
    }
  })()
  renewal = run
  const clear = () => { if (renewal === run) renewal = undefined }
  run.then(clear, clear)
  return run
}

// Only logout intent and an opaque login change marker persist, never credentials or account IDs.
let logoutLatched = false
export function logoutPending() {
  if (logoutLatched) return true
  for (const key of ['localStorage', 'sessionStorage'] as const) {
    try { if (globalThis[key].getItem(logoutKey) === '1') return true } catch { /* Try the other store. */ }
  }
  try { return history.state?.[logoutKey] === '1' } catch { return false }
}

function markLogout() {
  logoutLatched = true
  for (const key of ['localStorage', 'sessionStorage'] as const) {
    try {
      globalThis[key].setItem(logoutKey, '1')
      return
    } catch { /* Try the next fallback. */ }
  }
  // Keep a reload of this history entry locked even if both storage quotas are full.
  try { history.replaceState({ ...history.state, [logoutKey]: '1' }, '') } catch { /* Memory still protects remounts. */ }
}

// A confirmation from another tab must not delete a newer shared logout marker.
export function clearTabLogout() {
  logoutLatched = false
  try { sessionStorage.removeItem(logoutKey) } catch { /* Storage unavailable. */ }
  try {
    if (history.state?.[logoutKey] === '1') {
      const state = { ...history.state }
      delete state[logoutKey]
      history.replaceState(state, '')
    }
  } catch { /* History unavailable. */ }
}

export async function endSession() {
  markLogout()
  const inFlight = renewal
  const token = session?.access_token
  replaceSession(null)
  // Reissue may itself set a new cookie. Let it finish before clearing it.
  if (inFlight) await inFlight.catch(() => {})
  const response = await send('/members/logout', { method: 'POST' }, token)
  if (!response.ok) await decode(response)
  if (response.status !== 204) throw new ApiError(codeMessages.INVALID_RESPONSE, response.status, 'INVALID_RESPONSE')
  try { localStorage.removeItem(logoutKey) } catch { /* Storage unavailable. */ }
  clearTabLogout()
}

/** Restores a session from the HttpOnly refresh cookie. A missing or expired cookie returns null quietly. */
export async function restoreSession(): Promise<SessionTokens | null> {
  if (logoutPending()) return null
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
  if (previous && withdrawal?.expired) throw accountChanged()
  let response = await send(path, init, previous?.access_token)
  if (response.status === 401 && previous && session && generation === sessionGeneration) {
    const renewed = session !== previous ? session : await renewAccessToken()
    if (generation !== sessionGeneration) throw new ApiError('로그인 정보가 바뀌었어요. 다시 로그인해 주세요.', 401)
    response = await send(path, init, renewed.access_token)
    if (response.status === 401 && session === renewed && generation === sessionGeneration) expireSession()
  }
  if (previous && generation !== sessionGeneration && response.status !== 401) throw new ApiError('로그인 정보가 바뀌었어요. 다시 로그인해 주세요.', 401)
  return response
}

export async function apiBlob(path: string, signal?: AbortSignal): Promise<Blob> {
  const response = await authorizedResponse(path, { headers: { Accept: '*/*' }, cache: 'no-store', signal })
  if (!response.ok) return decode<never>(response)
  return response.blob()
}

export async function apiRequest<T>(path: string, init?: RequestInit, expectedStatus?: number): Promise<T> {
  const generation = sessionGeneration
  const response = await authorizedResponse(path, init)
  if (path === '/members/login' && init?.method === 'POST' && response.ok) {
    // The response headers already changed the cookie; don't wait for JSON or /me.
    signalLogin()
  }
  const result = await decode<T>(response)
  // Reading the body is asynchronous too. A previous account's response must not
  // publish settings or complete withdrawal under a replacement session.
  if (generation !== sessionGeneration && !anonymousPaths.has(path)) throw accountChanged()
  if (expectedStatus !== undefined && response.status !== expectedStatus) {
    throw new ApiError(codeMessages.INVALID_RESPONSE, response.status, 'INVALID_RESPONSE')
  }
  if (path === '/members/me' && (!init?.method || init.method === 'GET')) {
    if (!session) throw accountChanged()
    const id = memberId(result)
    if (accountId && id !== accountId) {
      replaceSession(null)
      throw accountChanged()
    }
    accountId = id
  }
  return result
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
