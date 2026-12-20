import { useEffect, useId, useLayoutEffect, useRef, useState } from 'react'
import type { Project } from '../data'
import type { RouteLinkClick } from '../shared/navigation'
import { Icon } from '../shared/ui/Icon'
import { observeVisibleRefresh } from '../submission/freshness'
import { readInbox, type InboxItem } from './api'
import { requestUrl, helpOwnership, originalWorkUrl } from './routes'
import './coordination.css'

const previewCount = 3

function rowId(item: InboxItem) {
  return `personal-${item.status === 'pending' ? 'request' : 'help'}-${item.id}`
}

function InboxGroup({ items, pending = false, onOpen }: {
  items: InboxItem[]; pending?: boolean; onOpen?: RouteLinkClick
}) {
  const listId = useId()
  const title = pending ? '받은 요청함' : '도와주기로 한 일'
  const [expanded, setExpanded] = useState(() => {
    // Back from a detail page: mount the destination before route focus restoration.
    const entry = typeof history !== 'undefined' && history.state?.teamplingRoute
    return Boolean(entry && entry.hash === location.hash && items.slice(previewCount).some(item => rowId(item) === entry.focusId))
  })
  const toggle = useRef<HTMLButtonElement>(null)
  const firstExtra = useRef<HTMLAnchorElement>(null)
  useLayoutEffect(() => {
    if (expanded && document.activeElement === toggle.current) firstExtra.current?.focus()
  }, [expanded])
  const remaining = items.length - previewCount
  const action = expanded ? '접기' : `${remaining}개 더 보기`
  return <section aria-label={title} className={pending ? 'tp-inbox-pending' : undefined}>
    <h2>{title} <span>{pending ? '답할 요청' : '수락'} {items.length}개</span></h2>
    <ul id={listId}>{(expanded ? items : items.slice(0, previewCount)).map((item, index) => {
      const href = pending ? requestUrl(item.project_id, item.work_id, item.id) : originalWorkUrl(item.project_id, item.work_id)
      return <li key={item.id}>
        <a ref={index === previewCount ? firstExtra : undefined} id={rowId(item)} href={href} onClick={onOpen}>
          <span className="tp-inbox-kind">{item.kind === 'help' ? '도움 요청' : '담당 변경 요청'}</span>
          <strong title={item.work_title}>{item.work_title}</strong>
          <small>{item.sender_name}님이 보냄 · {item.project_name}</small>
          {!pending && <small>{helpOwnership(item.assignee_names)}</small>}
          <span className="tp-inbox-action">{pending ? '답하기' : '할 일 보기'} <Icon name="right" size={15} /></span>
        </a>
      </li>
    })}</ul>
    {remaining > 0 && <button type="button" ref={toggle} className="tp-inbox-more" aria-expanded={expanded}
      aria-controls={listId} aria-label={`${title} ${action}`}
      onClick={() => setExpanded(value => !value)}>
      {action}
    </button>}
  </section>
}

export function InboxSections({ rows, showPending, onOpen }: {
  rows: InboxItem[]; showPending: boolean; onOpen?: RouteLinkClick
}) {
  const pending = showPending ? rows.filter(item => item.status === 'pending') : []
  const accepted = rows.filter(item => item.status === 'accepted' && item.kind === 'help')
  if (!pending.length && !accepted.length) return null
  return <div className="tp-personal-inbox">
    {!!pending.length && <InboxGroup items={pending} pending onOpen={onOpen} />}
    {!!accepted.length && <InboxGroup items={accepted} onOpen={onOpen} />}
  </div>
}

export function PersonalInbox({ projects, showPending = true, onOpen }: {
  projects: readonly Project[]; showPending?: boolean; onOpen: RouteLinkClick
}) {
  const [rows, setRows] = useState<InboxItem[]>([])
  const [failed, setFailed] = useState(false)
  const [retry, setRetry] = useState(0)
  const active = projects.length > 0
  useEffect(() => {
    if (!active) return
    let controller: AbortController | undefined
    function refresh() {
      controller?.abort()
      const request = controller = new AbortController()
      void readInbox(request.signal).then(next => {
        if (request.signal.aborted) return
        setRows(next)
        setFailed(false)
      }, () => {
        if (request.signal.aborted) return
        setRows([])
        setFailed(true)
      })
    }
    refresh()
    const stop = observeVisibleRefresh(refresh)
    return () => { controller?.abort(); stop() }
  }, [active, retry])
  if (!active) return null
  const allowed = new Set(projects.map(project => project.id))
  return failed ? <p role="alert">팀원 요청 목록을 불러오지 못했어요. <button type="button" onClick={() => setRetry(n => n + 1)}>팀원 요청 다시 불러오기</button></p>
    : <InboxSections rows={rows.filter(item => allowed.has(item.project_id))} showPending={showPending} onOpen={onOpen} />
}
