import { useCallback, useEffect, useRef, useState } from 'react'
import { ApiError } from '../api/client'

// Render each team independently. Retries never erase or refetch the other teams.
export function useProjectFeed<T>(scope: string, load: (id: string) => Promise<T>) {
  type Feed = { scope: string; results: Map<string, T>; failed: Set<string>; loading: boolean }
  const [state, setState] = useState<Feed>()
  const generation = useRef(0)
  const run = useCallback(async (retry?: string[], preserve = false) => {
    const version = ++generation.current
    const ids = retry ?? scope.split(',').filter(Boolean)
    setState(previous => ({ scope, results: (retry || preserve) && previous?.scope === scope ? previous.results : new Map(),
      failed: new Set(), loading: !!ids.length }))
    async function consume() {
      while (version === generation.current && ids.length) {
        const id = ids.shift()!
        try {
          const value = await load(id)
          if (version === generation.current) setState(s => s && ({ ...s, results: new Map(s.results).set(id, value) }))
        } catch (failure) {
          if (version === generation.current) setState(s => {
            if (!s) return s
            const results = new Map(s.results)
            if (failure instanceof ApiError && [401, 403, 404].includes(failure.status)) results.delete(id)
            return { ...s, results, failed: new Set(s.failed).add(id) }
          })
        }
      }
    }
    await Promise.all(Array.from({ length: Math.min(4, ids.length) }, consume))
    if (version === generation.current) setState(s => s && ({ ...s, loading: false }))
  }, [scope, load])
  useEffect(() => {
    void run()
    return () => { generation.current++ }
  }, [run])
  const current = state?.scope === scope ? state : undefined
  const failed = [...(current?.failed ?? [])]
  const refresh = useCallback(() => run(undefined, true), [run])
  return { results: current?.results ?? new Map<string, T>(), failed, loading: current?.loading ?? !!scope,
    retry: () => failed.length ? run(failed) : Promise.resolve(), refresh }
}
