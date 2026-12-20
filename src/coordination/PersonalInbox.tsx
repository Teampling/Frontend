import { useEffect, useState } from 'react'
import type { Project } from '../data'
import type { RouteLinkClick } from '../shared/navigation'
import { Icon } from '../shared/ui/Icon'
import { observeVisibleRefresh } from '../submission/freshness'
import { readInbox, type InboxItem } from './api'
import { requestUrl, helpOwnership, originalWorkUrl } from './routes'
import './coordination.css'

export function InboxSections({ rows, showPending, onOpen }: {
  rows: InboxItem[]; showPending: boolean; onOpen?: RouteLinkClick
}) {
  const pending = showPending ? rows.filter(item => item.status === 'pending') : []
  const accepted = rows.filter(item => item.status === 'accepted' && item.kind === 'help')
  if (!pending.length && !accepted.length) return null
  function row(item: InboxItem) {
    const reply = item.status === 'pending'
    const href = reply ? requestUrl(item.project_id, item.work_id, item.id) : originalWorkUrl(item.project_id, item.work_id)
    return <li key={item.id}>
      <a id={`personal-${reply ? 'request' : 'help'}-${item.id}`} href={href} onClick={onOpen}>
        <span className="tp-inbox-kind">{item.kind === 'help' ? '도움 요청' : '담당 변경 요청'}</span>
        <strong title={item.work_title}>{item.work_title}</strong>
        <small>{item.sender_name}님이 보냄 · {item.project_name}</small>
        {!reply && <small>{helpOwnership(item.assignee_names)}</small>}
        <span className="tp-inbox-action">{reply ? '답하기' : '할 일 보기'} <Icon name="right" size={15} /></span>
      </a>
    </li>
  }
  return <div className="tp-personal-inbox">
    {!!pending.length && <section aria-label="받은 요청함" className="tp-inbox-pending">
      <h2>받은 요청함 <span>답할 요청 {pending.length}개</span></h2>
      <ul>{pending.map(row)}</ul>
    </section>}
    {!!accepted.length && <section aria-label="도와주기로 한 일">
      <h2>도와주기로 한 일 <span>수락 {accepted.length}개</span></h2>
      <ul>{accepted.map(row)}</ul>
    </section>}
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