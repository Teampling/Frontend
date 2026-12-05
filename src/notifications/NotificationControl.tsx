import { useEffect, useLayoutEffect, useRef, useState } from 'react'
import { demoNoticeId } from '../longContentDemo'
import { useStored } from '../shared/storage'
import { Empty } from '../shared/ui/Content'

const existingNotifications = [
  { notification_id: 'demo-notice-review', project_id: 'teampling', target_type: 2, target_id: 'review', title: '금요일 데모 리뷰 안내', detail: '팀플링 웹 개발 · 새 공지' },
  { notification_id: 'demo-work-slides', project_id: 'teampling', target_type: 1, target_id: 'slides', title: '발표 자료 초안 작성', detail: '팀플링 웹 개발 · 내게 배정된 일' },
  ...Array.from({ length: 36 }, (_, index) => ({
    notification_id: 'scale-alert-' + (index + 1), project_id: 'teampling', target_type: 2,
    target_id: 'scale-notice-' + (index + 1), title: '팀 공지가 등록됐어요 · ' + (index + 1), detail: '팀플링 웹 개발 · 예시 알림',
  })),
]

const longDemoNotification = {
  notification_id: 'demo-long-notice-alert', project_id: 'teampling', target_type: 2, target_id: demoNoticeId,
  title: '[예시 알림] 휴대폰과 PC에서 프로젝트 공지, 담당 업무 및 채팅을 확인하는 팀플링 리허설의 순서와 결과 공유 안내',
  detail: '긴 제목과 본문 미리보기 확인용 알림입니다. 열면 긴 예시 공지의 전체 내용으로 이동합니다. 공지에서 기기별 점검 순서와 결과를 정리하는 방법을 마지막 문단까지 읽을 수 있습니다.',
}

export function NotificationControl({ route, showLongDemo }: { route: string; showLongDemo: boolean }) {
  const notifications = showLongDemo ? [longDemoNotification, ...existingNotifications] : existingNotifications
  const [read, setRead] = useStored<Record<string, string | null>>('read', {}, value => Array.isArray(value)
    ? Object.fromEntries(value.flatMap(index => existingNotifications[index] ? [[existingNotifications[index].notification_id, null]] : []))
    : value)
  const [readError, setReadError] = useState('')
  function saveRead(next: Record<string, string | null>) {
    try {
      localStorage.setItem('teampling-read', JSON.stringify(next))
    } catch {
      setReadError('읽음 상태를 이 브라우저에 저장하지 못했습니다.')
      return false
    }
    setRead(next)
    setReadError('')
    return true
  }
  const [notificationsOpen, setNotificationsOpen] = useState(() => route === '#notifications')
  const notificationControl = useRef<HTMLDivElement>(null)
  const notificationTrigger = useRef<HTMLButtonElement>(null)
  const notificationClose = useRef<HTMLButtonElement>(null)
  const unread = notifications.filter(notice => !Object.hasOwn(read, notice.notification_id)).length

  useLayoutEffect(() => setNotificationsOpen(route === '#notifications'), [route])

  useEffect(() => {
    if (!notificationsOpen) return
    notificationClose.current?.focus()
    function dismissOutside(event: globalThis.PointerEvent) {
      if (!(event.target instanceof Node) || notificationControl.current?.contains(event.target)) return
      const panelHadFocus = notificationControl.current?.contains(document.activeElement)
      setNotificationsOpen(false)
      if (panelHadFocus) requestAnimationFrame(() => {
        if (document.activeElement === document.body) notificationTrigger.current?.focus()
      })
    }
    function dismissOnEscape(event: KeyboardEvent) {
      if (event.key !== 'Escape') return
      event.preventDefault()
      setNotificationsOpen(false)
      notificationTrigger.current?.focus()
    }
    document.addEventListener('pointerdown', dismissOutside)
    document.addEventListener('keydown', dismissOnEscape)
    return () => {
      document.removeEventListener('pointerdown', dismissOutside)
      document.removeEventListener('keydown', dismissOnEscape)
    }
  }, [notificationsOpen])

  return <div className="notification-control" ref={notificationControl} onBlur={event => {
    if (event.relatedTarget instanceof Node && !event.currentTarget.contains(event.relatedTarget)) setNotificationsOpen(false)
  }}>
    <button className="notification-toggle" ref={notificationTrigger} type="button"
      aria-expanded={notificationsOpen} aria-controls={notificationsOpen ? 'notification-panel' : undefined}
      aria-label={unread ? `알림, 읽지 않은 알림 ${unread}개` : '알림'}
      onClick={() => setNotificationsOpen(!notificationsOpen)}>
      <svg width="20" height="20" viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round">
        <path d="M18 8a6 6 0 0 0-12 0c0 6-3 6-3 8h18c0-2-3-2-3-8M10 20a2 2 0 0 0 4 0" />
      </svg>
      {unread > 0 && <span className="notification-badge" aria-hidden="true">{unread}</span>}
    </button>
    {notificationsOpen && <section id="notification-panel" className="notification-panel" aria-labelledby="notification-panel-title">
      <div className="notification-panel-header">
        <h2 id="notification-panel-title">알림</h2>
        <button className="notification-close" ref={notificationClose} type="button" onClick={() => {
          setNotificationsOpen(false)
          notificationTrigger.current?.focus()
        }}>닫기</button>
      </div>
      <div className="toolbar"><button type="button" aria-disabled={!unread} onClick={() => {
        if (!unread) return
        const readAt = new Date().toISOString()
        saveRead({ ...Object.fromEntries(notifications.map(notice => [notice.notification_id, readAt])), ...read })
      }}>모두 읽음</button></div>
      {readError && <p className="status-feedback is-error" role="status">{readError}</p>}
      <div className="notification-list" tabIndex={0} role="region" aria-label="알림 목록">
        {notifications.length ? notifications.map(notice => {
          const id = notice.notification_id
          const isRead = Object.hasOwn(read, id)
          const target = '#project/' + notice.project_id + (notice.target_type === 2 ? '/notices/' : '/work/') + notice.target_id
          return <a className={'notification-item summary-row' + (!isRead ? ' unread' : '')} key={id} href={target} onClick={event => {
            if (!isRead && !saveRead({ ...read, [id]: new Date().toISOString() })) {
              event.preventDefault()
              return
            }
            if (event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return
            setNotificationsOpen(false)
            if (route === target) notificationTrigger.current?.focus()
          }}><strong className={notice.target_type === 2 ? 'text-preview' : undefined}>{notice.title}</strong><small className={notice.target_type === 2 ? 'text-preview' : undefined}>{notice.detail}</small>{!isRead && <small>읽지 않음</small>}</a>
        }) : <Empty>알림이 없어요.</Empty>}
      </div>
      <p className="muted">예시 알림 · 읽음은 이 브라우저에만 저장됩니다.</p>
    </section>}
  </div>
}
