import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react'
import type { MouseEvent } from 'react'
import { useAuth } from '../app/AuthProvider'
import { countNotifications, listNotifications, readNotifications } from '../api/messaging'
import type { Notification } from '../api/messaging'
import { useLiveSocket } from '../chat/useLiveSocket'
import { Empty } from '../shared/ui/Content'
import { LoadingSkeleton } from '../shared/ui/LoadingSkeleton'

function targetOf(item: Notification) {
  if (!item.project_id) return undefined
  const root = '#project/' + item.project_id
  if (item.target_type === 1 && item.target_id) return root + '/work/' + item.target_id
  if (item.target_type === 2 && item.target_id) return root + '/notices/' + item.target_id
  if (item.target_type === 0) return root
  return undefined
}

export function NotificationControl({ route }: { route: string }) {
  const { accessToken } = useAuth()
  const [open, setOpen] = useState(route === '#notifications')
  const [items, setItems] = useState<Notification[]>([])
  const [unread, setUnread] = useState(0)
  const [total, setTotal] = useState(0)
  const [pages, setPages] = useState(1)
  const [loading, setLoading] = useState(false)
  const [listLoaded, setListLoaded] = useState(false)
  const [error, setError] = useState('')
  const [reading, setReading] = useState(false)
  const panel = useRef<HTMLDivElement>(null)
  const trigger = useRef<HTMLButtonElement>(null)
  const closeButton = useRef<HTMLButtonElement>(null)
  const request = useRef<AbortController | null>(null)
  const activeRead = useRef(false)

  const showSkeleton = open && !listLoaded && !items.length && !error

  const refresh = useCallback(async () => {
    request.current?.abort()
    const controller = new AbortController()
    request.current = controller
    setLoading(true)
    setError('')
    try {
      const [, ...results] = await Promise.all([
        countNotifications(controller.signal).then(count => {
          if (!controller.signal.aborted) setUnread(count.count)
        }),
        ...Array.from({ length: open ? pages : 0 }, (_, index) => listNotifications(index + 1, controller.signal)),
      ])
      if (controller.signal.aborted) return
      if (open && results.length) {
        setItems([...new Map(results.flatMap(result => result.items).map(item => [item.notification_id, item])).values()])
        setTotal(results[0].total)
        setListLoaded(true)
      }
    } catch (error) {
      if (!controller.signal.aborted) setError(error instanceof Error ? error.message : '알림을 불러오지 못했어요.')
    } finally {
      if (!controller.signal.aborted) setLoading(false)
    }
  }, [open, pages])

  useLiveSocket('/notifications/ws', accessToken, () => void refresh(), () => void refresh())
  useEffect(() => {
    void refresh()
    function onVisible() { if (document.visibilityState === 'visible') void refresh() }
    document.addEventListener('visibilitychange', onVisible)
    return () => {
      request.current?.abort()
      document.removeEventListener('visibilitychange', onVisible)
    }
  }, [refresh])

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

  async function mark(id?: string) {
    if (activeRead.current) return false
    activeRead.current = true
    setReading(true)
    setError('')
    try {
      await readNotifications(id)
      setItems(current => current.map(item => !id || item.notification_id === id ? { ...item, is_read: true } : item))
      void refresh()
      return true
    } catch (error) {
      setError(error instanceof Error ? error.message : '읽음 상태를 변경하지 못했어요.')
      return false
    } finally {
      activeRead.current = false
      setReading(false)
    }
  }

  async function openNotice(event: MouseEvent<HTMLAnchorElement>, item: Notification, href: string) {
    if (event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return
    event.preventDefault()
    if (!item.is_read && !await mark(item.notification_id)) return
    setOpen(false)
    if (route === href) trigger.current?.focus()
    else location.hash = href
  }

  return <div className="notification-control" ref={panel} onBlur={event => {
    if (event.relatedTarget instanceof Node && !event.currentTarget.contains(event.relatedTarget)) setOpen(false)
  }}>
    <button className="notification-toggle" ref={trigger} type="button" aria-expanded={open}
      aria-controls={open ? 'notification-panel' : undefined} aria-label={unread ? `알림, 읽지 않은 알림 ${unread}개` : '알림'}
      onClick={() => setOpen(!open)}>
      <svg width="20" height="20" viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round">
        <path d="M18 8a6 6 0 0 0-12 0c0 6-3 6-3 8h18c0-2-3-2-3-8M10 20a2 2 0 0 0 4 0" />
      </svg>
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
        <button type="button" disabled={!unread || reading} onClick={() => void mark()}>모두 읽음</button>
        {error && <button type="button" onClick={() => void refresh()}>다시 시도</button>}
      </div>
      {error && <p role="alert" className="status-feedback is-error">{error}</p>}
      <div className="notification-list" tabIndex={0} role="region" aria-label="알림 목록" aria-busy={loading && !showSkeleton}>
        {showSkeleton && <LoadingSkeleton rows={3} label="알림을 불러오는 중이에요." />}
        {listLoaded && !error && !items.length && <Empty>알림이 없어요.</Empty>}
        {items.map(item => {
          const target = targetOf(item)
          const className = 'notification-item summary-row' + (!item.is_read ? ' unread' : '')
          const content = <><strong className="text-preview">{item.title}</strong>{item.detail && <small className="text-preview">{item.detail}</small>}</>
          return target
            ? <a className={className} key={item.notification_id} href={target} onClick={event => void openNotice(event, item, target)}>{content}{!item.is_read && <small>읽지 않음</small>}</a>
            : <div className={className} key={item.notification_id}>{content}{!item.is_read && <button type="button" disabled={reading} onClick={() => void mark(item.notification_id)}>읽음 표시</button>}</div>
        })}
      </div>
      {items.length < total && <button type="button" disabled={loading} onClick={() => setPages(current => current + 1)}>알림 더 보기</button>}
    </section>}
  </div>
}
