import { useEffect } from 'react'
import { replaceWorkspaceRoute } from '../app/useHashRoute'
import type { RouteLinkClick } from '../shared/navigation'
import { CoordinationPanel } from './CoordinationPanel'
import { requestUrl } from './routes'
import type { Request, Snapshot } from './api'

export function Redirect({ to }: { to: string }) {
  useEffect(() => { replaceWorkspaceRoute(to) }, [to])
  return <p role="status">이동 중…</p>
}

function RequestLinks({ data, projectId, memberId, requestId, onOpen }: {
  data: Snapshot; projectId: string; memberId: string; requestId?: string; onOpen: RouteLinkClick
}) {
  const work = new Map(data.works.map(item => [item.id, item.title]))
  const mine = data.requests.filter(item => item.sender_id === memberId || item.recipient_id === memberId)
  const target = mine.find(item => item.id === requestId)
  if (target && work.has(target.work_id)) return <Redirect to={requestUrl(projectId, target.work_id, target.id)} />
  const labels = { pending: '응답 대기', accepted: '수락', declined: '거절', cancelled: '취소', stale: '만료' }
  const received = (item: Request) => item.recipient_id === memberId
  const pending = (item: Request) => received(item) && item.status === 'pending'
  const rows = [...mine.filter(pending), ...mine.filter(item => !pending(item))]
  return <section className="tp-coord-section">
    <h2>팀원 요청 내역</h2>
    {requestId && <p role="status">현재 열 수 없는 요청이에요. 아래에서 다른 요청을 확인하세요.</p>}
    {rows.length ? <ul className="tp-coord-list">{rows.map(item => {
      const peer = data.people.find(person => person.id === (received(item) ? item.sender_id : item.recipient_id))
      return <li key={item.id}>
        {work.has(item.work_id) ? <a id={`history-${item.id}`} onClick={onOpen} href={requestUrl(projectId, item.work_id, item.id)}>
          {work.get(item.work_id)}</a> : '삭제된 할 일'}
        <p>{peer?.name ?? '이전 팀원'}님{received(item) ? '에게 받은' : '에게 보낸'} {item.kind === 'help' ? '도움 요청' : '담당 변경 요청'} · {labels[item.status]}</p>
      </li>
    })}</ul> : <p>주고받은 요청이 없어요. 할 일 상세에서 팀원에게 도움을 요청할 수 있어요.</p>}
  </section>
}

export function RequestDestination({ reload, ...props }: Omit<Parameters<typeof RequestLinks>[0], 'data'> & {
  reload: () => Promise<void>
}) {
  return <>
    <a href={`#project/${props.projectId}/work`}>할 일 목록으로</a>
    <CoordinationPanel projectId={props.projectId} reload={reload}>
      {({ data }) => <RequestLinks {...props} data={data} />}
    </CoordinationPanel>
  </>
}
