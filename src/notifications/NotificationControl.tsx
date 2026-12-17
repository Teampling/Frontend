import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react'
import type { MouseEvent } from 'react'
import { useAuth } from '../app/AuthProvider'
import { apiErrorMessage } from '../api/client'
import { formatDateTimeLabel } from '../shared/deadlines'
import { useStored } from '../shared/storage'
import { countNotifications, listNotifications, readNotifications } from '../api/messaging'
import type { Notification } from '../api/messaging'
import { useLiveSocket } from '../chat/useLiveSocket'
import { Empty } from '../shared/ui/Content'
import { LoadingSkeleton } from '../shared/ui/LoadingSkeleton'
import type { Project } from '../data'
import { describeNotification, groupAlerts, mergeNotificationPage, notificationCategories, openAlert, removedProjectId, trackRead, visibleNotifications } from './presentation'

export function NotificationControl({ route, projects = [], onProjectRemoved, onReconcileProjects }: {
  route: string; projects?: Project[]; onProjectRemoved?: (id: string) => Promise<void>; onReconcileProjects?: () => void
}) {
  const { accessToken, member } = useAuth()
  const [hiddenCategories, setHiddenCategories] = useStored<string[]>(
    'notification-hidden-categories-' + (member?.id ?? ''), [],
    value => Array.isArray(value) ? value.filter(item => typeof item === 'string') : [],
  )
  const [lastUpdated, setLastUpdated] = useState<Date>()
  const [open, setOpen] = useState(route === '#notifications')
  const [items, setItems] = useState<Notification[]>([])
  const [unread, setUnread] = useState(0)
  const [nextPage, setNextPage] = useState<number>()
  const [moreError, setMoreError] = useState(false)
  const [loading, setLoading] = useState(false)
  const [listLoaded, setListLoaded] = useState(false)
  const [error, setError] = useState('')
  const [reading, setReading] = useState(false)
  const panel = useRef<HTMLDivElement>(null)
  const trigger = useRef<HTMLButtonElement>(null)
  const closeButton = useRef<HTMLButtonElement>(null)
  const request = useRef<AbortController | null>(null)
  const moreRequest = useRef<AbortController | null>(null)
  const loadedPages = useRef(1)
  const activeReads = useRef(new Set<string>())
  const [failed, setFailed] = useState<string[]>([])
  const [revision, setRevision] = useState(0)
  const [unreadOnly, setUnreadOnly] = useState(false)
  const retryTimers = useRef(new Map<string, number>())
  const mounted = useRef(false)
  useEffect(() => {
    mounted.current = true
    return () => {
      mounted.current = false
      retryTimers.current.forEach(timer => window.clearTimeout(timer))
    }
  }, [])

  const showSkeleton = open && !listLoaded && !items.length && !error

  const refresh = useCallback(async (quiet = false) => {
    request.current?.abort()
    moreRequest.current?.abort()
    moreRequest.current = null
    const controller = new AbortController()
    request.current = controller
    if (!quiet) {
      loadedPages.current = 1
      setItems([])
      setNextPage(undefined)
      setListLoaded(false)
    }
    setLoading(open)
    setError('')
    setMoreError(false)
    if (!open || !unreadOnly) {
      // The badge stays independent when the list cannot provide the unread total.
      void countNotifications(controller.signal).then(count => {
        if (!controller.signal.aborted) { setUnread(count.count); setLastUpdated(new Date()) }
      }).catch(() => {
        if (!controller.signal.aborted) setError(previous => previous || '안 읽은 알림 수를 불러오지 못했어요.')
      })
    }
    if (!open) return

    try {
      const through = loadedPages.current
      const rows = new Map<string, Notification>()
      let total: number | undefined, next: number | undefined, loaded = 1
      for (let page = 1; page <= through; page++) {
        const result = await listNotifications(page, controller.signal, unreadOnly)
        if (controller.signal.aborted) return
        for (const item of result.items) rows.set(item.notification_id, item)
        if ((total !== undefined && result.total !== total) || rows.size !== Math.min(page * result.size, result.total)) {
          // Offset boundaries moved mid-read. Keep the existing view instead of applying a mixed prefix.
          throw new Error('알림 목록이 바뀌었어요. 다시 불러와 주세요.')
        }
        total = result.total
        loaded = page
        next = rows.size < total ? page + 1 : undefined
        if (!next) break
      }
      loadedPages.current = loaded
      setItems([...rows.values()])
      setNextPage(next)
      if (unreadOnly && total !== undefined) setUnread(total)
      setListLoaded(true)
      setLastUpdated(new Date())
    } catch (error) {
      if (!controller.signal.aborted) setError(apiErrorMessage(error))
    } finally {
      if (!controller.signal.aborted) setLoading(false)
    }
  }, [open, unreadOnly])

  async function loadMore() {
    if (nextPage === undefined || loading || moreRequest.current) return
    const controller = new AbortController()
    moreRequest.current = controller
    setLoading(true)
    setMoreError(false)
    try {
      const result = await listNotifications(nextPage, controller.signal, unreadOnly)
      if (controller.signal.aborted) return
      loadedPages.current = nextPage
      setItems(current => mergeNotificationPage(current, result.items))
      setNextPage(nextPage * result.size < result.total ? nextPage + 1 : undefined)
      if (unreadOnly) setUnread(result.total)
    } catch {
      if (!controller.signal.aborted) setMoreError(true)
    } finally {
      if (!controller.signal.aborted) {
        moreRequest.current = null
        setLoading(false)
      }
    }
  }

  const openedOnce = useRef(false)
  const socket = useLiveSocket('/notifications/ws', accessToken, event => {
    // Redis confirms delivery is active; a browser open alone is too early.
    if (event.type === 'notification_subscription_ready') onReconcileProjects?.()
    const removed = removedProjectId(event)
    if (removed) void onProjectRemoved?.(removed).catch(() => {})
    window.dispatchEvent(new Event('teampling:activity'))
    void refresh(true)
  }, () => {
    // The first open races the initial load; only reconnects need a catch-up.
    if (openedOnce.current) void refresh(true)
    openedOnce.current = true
  })
  const lastRefresh = useRef<typeof refresh | undefined>(undefined)
  useLayoutEffect(() => {
    const quiet = lastRefresh.current === refresh
    lastRefresh.current = refresh
    void refresh(quiet)
    return () => {
      request.current?.abort()
      moreRequest.current?.abort()
    }
  }, [revision, refresh])

  useLayoutEffect(() => {
    function onVisible() {
      if (document.visibilityState !== 'visible') return
      onReconcileProjects?.()
      window.dispatchEvent(new Event('teampling:activity'))
      void refresh(true)
    }
    // Pub/Sub is a hint: reconcile from persisted notifications even if a frame was lost.
    const interval = window.setInterval(() => {
      if (document.visibilityState === 'visible' && !moreRequest.current) void refresh(true)
    }, 30_000)
    document.addEventListener('visibilitychange', onVisible)
    window.addEventListener('online', onVisible)
    window.addEventListener('focus', onVisible)
    return () => {
      window.clearInterval(interval)
      document.removeEventListener('visibilitychange', onVisible)
      window.removeEventListener('online', onVisible)
      window.removeEventListener('focus', onVisible)
    }
  }, [refresh, onReconcileProjects])

  useLayoutEffect(() => setOpen(route === '#notifications'), [route])
  useEffect(() => {
    if (!open) return
    closeButton.current?.focus()
    function dismissOutside(event: PointerEvent) {
      if (event.target instanceof Node && !panel.current?.contains(event.target)) setOpen(false)
    }
    function dismissOnEscape(event: KeyboardEvent) {
      if (event.key !== 'Escape') return
      event.preventDefault()
      setOpen(false)
      trigger.current?.focus()
    }
    document.addEventListener('pointerdown', dismissOutside)
    document.addEventListener('keydown', dismissOnEscape)
    return () => {
      document.removeEventListener('pointerdown', dismissOutside)
      document.removeEventListener('keydown', dismissOnEscape)
    }
  }, [open])

  function mark(id: string, retry = true) {
    setReading(true)
    return trackRead(id, activeReads.current, () => readNotifications(id || undefined), (key, failure) => {
      if (!mounted.current) return
      setReading(activeReads.current.size > 0)
      window.clearTimeout(retryTimers.current.get(key))
      retryTimers.current.delete(key)
      if (failure) {
        setFailed(current => [...new Set([...current, key])])
        // Never automatically repeat a bulk write: newer arrivals may be unread.
        if (key && retry) retryTimers.current.set(key, window.setTimeout(() => void mark(key, false), 3500))
        return
      }
      setFailed(current => key ? current.filter(value => value !== key) : [])
      request.current?.abort()
      moreRequest.current?.abort()
      // A response to bulk mark does not cover rows that arrived while it was pending.
      if (key) setItems(current => current.map(item => item.notification_id === key ? { ...item, is_read: true } : item))
      // Refresh using the current panel/filter, never decrement a possibly stale count locally.
      setRevision(value => value + 1)
    })
  }

  function openNotice(event: MouseEvent<HTMLAnchorElement>, item: Notification, href: string) {
    if (event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return
    event.preventDefault()
    setOpen(false)
    void openAlert(href, target => {
      if (route === target) trigger.current?.focus()
      else location.hash = target
    }, () => item.is_read ? Promise.resolve() : mark(item.notification_id))
  }

  function row(item: Notification) {
    const { label, subject, detail, target, source } = describeNotification(item, projects)
    const className = 'notification-item summary-row' + (!item.is_read ? ' unread' : '')
    const date = item.created_at && new Date(item.created_at)
    const content = <>
      <small className="alert-origin">{source && source !== subject && <b>{source}</b>}
        {date && Number.isFinite(date.getTime()) && item.created_at && <time dateTime={item.created_at}>{formatDateTimeLabel(item.created_at)}</time>}
      </small>
      <strong>{label}</strong>
      {subject && <span className="text-preview">{subject}</span>}
      {detail && <small className="text-preview">{detail}</small>}
    </>
    return target
      ? <a className={className} key={item.notification_id} href={target} onClick={event => openNotice(event, item, target)}>{content}{!item.is_read && <small>안 읽음</small>}</a>
      : <div className={className} key={item.notification_id}>{content}{!item.is_read && <button type="button" disabled={reading} onClick={() => void mark(item.notification_id)}>읽음 표시</button>}</div>
  }

  const filtered = items.filter(item => !unreadOnly || !item.is_read)
  const visible = visibleNotifications(filtered, hiddenCategories)
  const hiddenCount = filtered.length - visible.length
  const connectionText = socket.connection === 'ready'
    ? '실시간 알림 연결됨' + (lastUpdated ? ` · 마지막 갱신 ${formatDateTimeLabel(lastUpdated.toISOString())}` : '')
    : socket.connection === 'connecting' ? '실시간 알림에 연결하는 중이에요. 새 알림이 늦게 보일 수 있어요.'
    : socket.connection === 'reconnecting' ? '실시간 알림 연결이 끊겨 자동으로 다시 연결하고 있어요. 새 알림이 늦게 보일 수 있어요.'
    : '실시간 알림 연결이 종료됐어요. 로그인 상태를 확인해 주세요.'

  return <div className="notification-control" ref={panel} onBlur={event => {
    if (event.relatedTarget instanceof Node && !event.currentTarget.contains(event.relatedTarget)) setOpen(false)
  }}>
    <button className="notification-toggle" ref={trigger} type="button" aria-expanded={open}
      aria-controls={open ? 'notification-panel' : undefined} aria-label={unread ? `알림, 읽지 않은 알림 ${unread}개` : '알림'}
      title="알림" onClick={() => setOpen(!open)}>
      <svg width="20" height="20" viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round">
        <path d="M18 8a6 6 0 0 0-12 0c0 6-3 6-3 8h18c0-2-3-2-3-8M10 20a2 2 0 0 0 4 0" />
      </svg>
      <span className="notification-toggle-label">알림</span>
      {unread > 0 && <span className="notification-badge" aria-hidden="true">{unread > 99 ? '99+' : unread}</span>}
    </button>
    {open && <section id="notification-panel" className="notification-panel" aria-labelledby="notification-panel-title">
      <div className="notification-panel-header">
        <h2 id="notification-panel-title">알림</h2>
        <button className="notification-close" ref={closeButton} type="button" onClick={() => {
          setOpen(false)
          trigger.current?.focus()
        }}>닫기</button>
      </div>
      <div className="toolbar">
        {[false, true].map(only => <button key={String(only)} type="button" aria-pressed={only === unreadOnly} onClick={() => {
          if (only === unreadOnly) return
          setUnreadOnly(only)
        }}>{only ? '안 읽음' : '전체'}</button>)}
        <button type="button" disabled={!unread || reading || loading} onClick={() => void mark('')}>모두 읽음</button>
      </div>
      <p className="muted notification-connection" role="status">{connectionText}
        {socket.connection !== 'ready' && socket.connection !== 'connecting' &&
          <button type="button" onClick={socket.reconnect}>지금 다시 연결</button>}
      </p>
      <details className="notification-settings">
        <summary>알림 설정</summary>
        <p className="muted">이 기기의 목록에서만 숨겨요. 안 읽은 개수에는 포함되고, 모두 읽음을 누르면 숨긴 알림도 읽음 처리돼요.</p>
        {notificationCategories.map(category => <label key={category.id}>
          <input type="checkbox" checked={!hiddenCategories.includes(category.id)} onChange={event => {
            setHiddenCategories(current => event.target.checked
              ? current.filter(id => id !== category.id)
              : [...current, category.id])
          }} />{category.label} 표시
        </label>)}
      </details>
      <div className="notification-list" tabIndex={0} role="region" aria-label="알림 목록" aria-busy={loading && !showSkeleton}>
        {showSkeleton && <LoadingSkeleton rows={3} label="알림을 불러오는 중이에요." />}
        {error && <p role="alert" className="status-feedback is-error">{error} <button type="button" onClick={() => void refresh(true)}>알림 다시 불러오기</button></p>}
        {failed.length > 0 && <p role="alert" className="status-feedback is-error">읽음 처리를 완료하지 못했어요. <button type="button" disabled={reading}
          onClick={() => failed.forEach(id => void mark(id, false))}>읽음 다시 시도</button></p>}
        {hiddenCount > 0 && <p className="muted" role="status">숨긴 종류 알림 {hiddenCount}건은 표시하지 않아요.
          <button type="button" onClick={() => setHiddenCategories([])}>모두 표시</button></p>}
        {listLoaded && !error && !visible.length && (hiddenCount > 0
          ? <Empty action={<button type="button" onClick={() => setHiddenCategories([])}>모두 표시</button>}>표시할 알림이 없어요. 숨긴 종류를 확인해 주세요.</Empty>
          : <Empty>{unreadOnly ? '안 읽은 알림이 없어요.' : '알림이 없어요. 새 소식이 오면 여기에 표시돼요.'}</Empty>)}
        {groupAlerts(visible).map(([first, ...rest]) =>
          <div key={first.notification_id} className="alert-group">
            {row(first)}
            {rest.length > 0 && <details><summary>같은 할 일의 이전 알림 {rest.length}건 · 안 읽음 {rest.filter(item => !item.is_read).length}건</summary>
              {rest.map(row)}</details>}
          </div>)}
      </div>
      {moreError && <p role="alert" className="status-feedback is-error">다음 알림을 불러오지 못했어요.</p>}
      {nextPage !== undefined && <button type="button" disabled={loading} onClick={() => void loadMore()}>
        {moreError ? '다음 알림 다시 불러오기' : '알림 더 보기'}
      </button>}
    </section>}
  </div>
}