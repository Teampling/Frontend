import { useCallback, useLayoutEffect, useRef, useState } from 'react'
import { getSettings, putSettings, type AccountSettings } from '../api/account'
import { readStored } from '../shared/storage'
import { notificationCategories } from './presentation'

const changed = 'teampling:notification-settings'

// Mounted inside the member-keyed workspace. Only read while a consumer is visible.
export function useNotificationSettings(memberId?: string) {
  const legacyKey = 'notification-hidden-categories-' + memberId
  const [current, setCurrent] = useState<AccountSettings>()
  const [failed, setFailed] = useState(false)
  const request = useRef<AbortController | null>(null)
  const savedVersion = useRef(0)
  const source = useRef(Symbol())
  const accept = useCallback((next: AccountSettings) => {
    if (next.version > 0) {
      try { localStorage.removeItem('teampling-' + legacyKey) } catch { /* Server settings take precedence. */ }
    } else {
      // Keep this member's old filter until they explicitly save to their account.
      const stored = readStored<unknown>(legacyKey, null)
      if (Array.isArray(stored)) next = { ...next, hidden_categories: notificationCategories
        .map(category => category.id).filter(id => stored.includes(id)) }
    }
    setCurrent(previous => previous && previous.version > next.version ? previous : next)
    setFailed(false)
  }, [legacyKey])
  const reload = useCallback(async () => {
    request.current?.abort()
    const controller = new AbortController()
    request.current = controller
    const savedAtStart = savedVersion.current
    try {
      const settings = await getSettings(controller.signal)
      if (controller.signal.aborted) return false
      // A peer read can outlive our PUT and still carry a newer revision.
      if (savedVersion.current !== savedAtStart && settings.version <= savedVersion.current) return false
      accept(settings)
      return true
    } catch {
      if (!controller.signal.aborted && savedVersion.current === savedAtStart) setFailed(true)
      return false
    }
  }, [accept])
  useLayoutEffect(() => {
    if (!memberId) {
      setCurrent(undefined)
      setFailed(false)
      return
    }
    void reload()
    const refresh = () => { if (document.visibilityState === 'visible') void reload() }
    const onStorage = (event: StorageEvent) => { if (event.key === changed && event.newValue) refresh() }
    const onChange = (event: Event) => { if ((event as CustomEvent).detail !== source.current) refresh() }
    window.addEventListener('focus', refresh)
    document.addEventListener('visibilitychange', refresh)
    window.addEventListener('storage', onStorage)
    window.addEventListener(changed, onChange)
    return () => {
      request.current?.abort()
      window.removeEventListener('storage', onStorage)
      window.removeEventListener(changed, onChange)
      window.removeEventListener('focus', refresh)
      document.removeEventListener('visibilitychange', refresh)
    }
  }, [memberId, reload])
  async function save(draft: AccountSettings) {
    const result = await putSettings(draft)
    savedVersion.current = result.version
    accept(result)
    // Broadcast invalidation only: another tab may belong to a different account.
    // The original editor may have unmounted while the write was in flight.
    window.dispatchEvent(new CustomEvent(changed, { detail: source.current }))
    try {
      localStorage.setItem(changed, '1')
      localStorage.removeItem(changed)
    } catch { /* Focus and visibility still refresh when storage is unavailable. */ }
  }
  const legacy = current?.version === 0 && current.hidden_categories.length > 0
  return { current, failed, reload, save, legacy }
}
