import { useEffect, useRef, useState } from 'react'
import type { SetStateAction } from 'react'

export function readStored<T>(key: string, fallback: T, normalize?: (value: T, fromSeed: boolean) => T): T {
  try {
    const stored = localStorage.getItem('teampling-' + key)
    const value = stored ? JSON.parse(stored) as T : fallback
    return normalize ? normalize(value, !stored) : value
  } catch {
    return normalize ? normalize(fallback, true) : fallback
  }
}

export function useStored<T>(key: string, fallback: T, normalize?: (value: T, fromSeed: boolean) => T) {
  const [value, setValue] = useState(() => readStored(key, fallback, normalize))
  useEffect(() => {
    try { localStorage.setItem('teampling-' + key, JSON.stringify(value)) } catch { /* Storage can be unavailable. */ }
  }, [key, value])
  return [value, setValue] as const
}

const navigationCache = new Map<string, string>()

export function useListState<T>(key: string, fallback: T) {
  const storageKey = 'teampling-navigation-' + key
  const [value, setValue] = useState<T>(() => {
    try {
      const stored = navigationCache.get(storageKey) ?? sessionStorage.getItem(storageKey)
      return stored === null ? fallback : JSON.parse(stored) as T
    } catch { return fallback }
  })
  const latest = useRef(value)
  function save(next: SetStateAction<T>) {
    const updated = typeof next === 'function' ? (next as (previous: T) => T)(latest.current) : next
    latest.current = updated
    const serialized = JSON.stringify(updated)
    navigationCache.set(storageKey, serialized)
    try { sessionStorage.setItem(storageKey, serialized) } catch { /* In-memory navigation and drafts still work. */ }
    setValue(updated)
  }
  return [value, save] as const
}
