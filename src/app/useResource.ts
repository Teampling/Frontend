import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react'
import { ApiError, apiErrorMessage } from '../api/client'

export function useResource<T>(scope: string | null, load: (publish: (data: T) => void, signal: AbortSignal) => Promise<T>) {
  const cache = useRef(new Map<string, T>())
  const version = useRef(0)
  const pending = useRef<AbortController | null>(null)
  const reconcileQueued = useRef(false)
  const active = useRef({ scope, load })
  const [status, setStatus] = useState<{ scope: string; loading: boolean; error: string }>()

  useLayoutEffect(() => {
    active.current = { scope, load }
    version.current++
    return () => {
      version.current++
      pending.current?.abort()
      pending.current = null
      reconcileQueued.current = false
    }
  }, [scope, load])

  const refresh = useCallback(async (updateCached?: (data: T) => T, key = active.current.scope): Promise<void> => {
    if (key === null) return
    const cached = cache.current.get(key)
    if (updateCached && cached !== undefined) cache.current.set(key, updateCached(cached))
    if (key !== active.current.scope) return
    reconcileQueued.current = false
    const request = ++version.current
    const fetchResource = active.current.load
    pending.current?.abort()
    const controller = new AbortController()
    pending.current = controller
    setStatus({ scope: key, loading: true, error: '' })
    try {
      const data = await fetchResource(partial => {
        if (request !== version.current) return
        cache.current.set(key, partial)
        setStatus({ scope: key, loading: true, error: '' })
      }, controller.signal)
      if (request !== version.current) return
      cache.current.set(key, data)
      setStatus({ scope: key, loading: false, error: '' })
    } catch (failure) {
      if (request !== version.current) return
      if (failure instanceof ApiError && [401, 403, 404].includes(failure.status)) cache.current.delete(key)
      setStatus({ scope: key, loading: false, error: apiErrorMessage(failure) })
      throw failure
    } finally {
      if (pending.current === controller) {
        pending.current = null
        if (reconcileQueued.current) void refresh().catch(() => {})
      }
    }
  }, [])

  useEffect(() => {
    if (scope !== null) void refresh().catch(() => {})
  }, [scope, load, refresh])

  // 서버 응답을 기다리지 않고 캐시를 먼저 바꿔 화면에 바로 반영해요.
  // 진행 중이던 요청은 버려서, 바뀌기 전 목록이 늦게 덮어쓰지 못하게 해요.
  const evict = useCallback((key: string | null, updateCached: (data: T) => T): void => {
    if (key === null) return
    const cached = cache.current.get(key)
    if (cached === undefined) return
    version.current++
    pending.current?.abort()
    pending.current = null
    reconcileQueued.current = false
    cache.current.set(key, updateCached(cached))
    if (key === active.current.scope) setStatus({ scope: key, loading: false, error: '' })
  }, [])

  const reconcile = useCallback(() => {
    // A response already in flight may predate the reconnect or resume.
    if (pending.current) reconcileQueued.current = true
    else void refresh().catch(() => {})
  }, [refresh])

  const data = scope === null ? undefined : cache.current.get(scope)
  const current = status?.scope === scope ? status : undefined
  return { data, loading: scope !== null && (current?.loading ?? data === undefined), error: current?.error ?? '', refresh, reconcile, evict }
}
