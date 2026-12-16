import { useEffect, useLayoutEffect, useRef, useState } from 'react'
import { openDirectRoom } from '../api/messaging'
import { apiErrorMessage } from '../api/client'
import { changeWorkStatus, handoverWork } from '../api/work'
import { useAuth } from '../app/AuthProvider'
import { coordinationApi, type Snapshot } from '../coordination/api'
import { statuses, type Project, type Status, type Task } from '../data'
import { projectUrl } from '../shared/navigation'
import { projectMembers } from '../shared/project'
import { Empty } from '../shared/ui/Content'
import { Icon } from '../shared/ui/Icon'
import { SmartText } from '../shared/ui/SmartText'
import { canMove, findTaskConversation, memberLabel, statusLabel } from './model'
import { observeVisibleRefresh } from '../submission/freshness'

import { TaskActivity } from './TaskActivity'
import { taskLabel } from './taskReview'
import { TaskEditor } from './TaskEditor'
import { taskDeadline, timedEnd, teamDay, teamTime } from './taskDates'
import './taskDetail.css'

type Props = { project: Project; taskId: string; returnTo?: string; reload: () => Promise<void> }

export function TaskDetail({ project, taskId, reload, returnTo }: Props) {
  const memberId = useAuth().member?.id ?? ''
  // The back link and Escape create a new hash entry, unlike the browser Back button.
  // Mark only a direct return to the launching list, before its layout effect runs.
  useLayoutEffect(() => () => {
    if (returnTo === '#tasks/all' && location.hash === returnTo) {
      history.replaceState({ ...history.state, taskListMember: memberId }, '')
    }
  }, [memberId, returnTo])
  const task = project.tasks.find(item => item.id === taskId)
  const back = returnTo ?? projectUrl(project, 'work')
  const previous = returnTo?.startsWith('#tasks') ? '내 할 일' : returnTo === '#home' ? '홈'
    : returnTo?.endsWith('/overview') ? '프로젝트 개요' : returnTo?.endsWith('/resources') ? '자료' : '프로젝트 할 일'
  return <section className="st-detail">
    <a className="st-back" href={back}><Icon name="back" size={17} />{previous}</a>
    {task ? <Details key={`${memberId}/${project.id}/${taskId}`} {...{ memberId, project, task, reload, back }} />
      : <Empty>할 일을 찾을 수 없어요. 프로젝트에서 다른 할 일을 선택하세요.</Empty>}
  </section>
}

function Details({ memberId, project, task, reload, back }: Pick<Props, 'project' | 'reload'> & {
  task: Task; memberId: string; back: string
}) {
  const [editing, setEditing] = useState<Task>()
  const [feedback, setFeedback] = useState('')
  const [pending, setPending] = useState(false)
  const metadata = useRef<HTMLElement>(null)
  const restoreFocus = useRef(false)
  const completion = useRef<HTMLButtonElement>(null)
  const reviewStatus = useRef(task.review_status)
  const lock = useRef(false)
  const mounted = useRef(false)
  useEffect(() => {
    mounted.current = true
    return () => { mounted.current = false }
  }, [])
  useEffect(() => {
    if (pending) return
    if (reviewStatus.current === 'requested' && task.review_status === 'approved' && document.activeElement === document.body) {
      completion.current?.focus()
    }
    reviewStatus.current = task.review_status
  }, [pending, task.review_status])

  useLayoutEffect(() => {
    if (editing || !restoreFocus.current) return
    restoreFocus.current = false
    if (document.activeElement === document.body) metadata.current?.focus()
  }, [editing])

  async function refresh() {
    try { await reload() } catch { setFeedback('저장했지만 화면을 새로 불러오지 못했어요.') }
  }
  async function update(request: () => Promise<unknown>, onError: (message: string) => void = setFeedback) {
    if (lock.current) return false
    lock.current = true
    setFeedback('')
    setPending(true)
    try {
      await request()
      await refresh()
      return true
    } catch (error) {
      onError(apiErrorMessage(error))
      return false
    } finally {
      lock.current = false
      setPending(false)
    }
  }
  async function contactMember(contact?: string | null) {
    if (!memberId || !contact || memberId === contact || lock.current) return
    const from = location.hash
    lock.current = true
    setPending(true)
    setFeedback('')
    try {
      const room = await openDirectRoom(project.id, contact)
      if (mounted.current && location.hash === from) location.hash = projectUrl(project, 'rooms/' + room.id)
    } catch (error) {
      setFeedback(error instanceof Error ? error.message : '대화방을 열지 못했어요.')
    } finally {
      lock.current = false
      setPending(false)
    }
  }
  function close() {
    restoreFocus.current = true
    setEditing(undefined)
  }
  if (editing) return <TaskEditor project={project} task={editing} onClose={close}
    onSaved={async () => { close(); await refresh() }} onDeleted={async () => { await refresh(); location.hash = back }} />
  function header(current: Task, waiting: boolean, busy: boolean, refreshCurrent: () => Promise<void>) {
    const assigned = Boolean(memberId && current.assignee_ids?.includes(memberId))
    const author = Boolean(memberId && current.author_id === memberId)
    const orphan = Boolean(current.author_id && project.member_records && !projectMembers(project).some(m => m.id === current.author_id))
    const contact = orphan ? project.leader_id : current.author_id
    const canContact = Boolean(memberId && contact && memberId !== contact)
    const assignees = current.assignee_ids?.length ? current.assignee_ids.map(id => memberLabel(project, id)).join(', ')
      : current.assignee || '미배정'
    const deadline = taskDeadline(current)
    const end = timedEnd(current)
    const movable = canMove(current, memberId)
    const complete = current.review_status === 'approved' && current.status !== '완료' && canMove(current, memberId, '완료')
    function move(status: Status) {
      if (busy || status === current.status || !canMove(current, memberId, status)) return
      void update(async () => {
        await changeWorkStatus(project.id, current.id, status)
        await refreshCurrent()
      })
    }
    return <header className="tp-task-heading">
      <div className="tp-task-eyebrow"><small>{taskLabel(current, '할 일')}</small>
        <span className="tp-task-state" data-current-review={waiting || undefined}>
          {waiting ? '확인 기다리는 중' : current.status === '완료' ? '완료'
            : current.review_status === 'changes' ? '수정 필요'
            : current.review_status === 'approved' ? '검토 승인됨' : statusLabel(current.status)}
        </span>
      </div>
      <h2>{current.title}</h2>
      <p className="tp-quick-facts"><span>담당 · {assignees}</span><span aria-hidden="true"> · </span>
        {current.due ? <time dateTime={end ?? current.due} data-deadline={deadline?.kind}>
          {deadline?.days === 1 ? '내일까지' : deadline?.label ?? current.due}
        </time> : '마감 미정'}</p>
      {!waiting && current.detail && <p className="st-description"><SmartText text={current.detail} /></p>}
      {movable && <div className="st-line tp-task-actions">
        <span className="st-state"><select disabled={busy} value={current.status}
          aria-label={current.title + (waiting || current.review_status === 'approved' ? ' 진행 단계' : ' 상태')}
          onChange={event => move(event.target.value as Status)}>
          {statuses.filter(status => status === current.status || canMove(current, memberId, status) && (!complete || status !== '완료'))
            .map(status => <option key={status} value={status}>{statusLabel(status)}{status !== current.status && (status === '완료' ? '로 이동' : '으로 이동')}</option>)}
        </select></span>
        {complete && <button ref={completion} className="st-primary" disabled={busy}
          onClick={() => move('완료')}>할 일 완료로 이동</button>}
      </div>}
      {feedback && <p role="alert">{feedback}</p>}
      <details className="tp-detail-meta">
        <summary ref={metadata}>할 일 정보</summary>
        <dl className="st-facts">
          {current.due && <><dt>정확한 마감</dt><dd><time dateTime={end ?? current.due}>{current.due} · {end ? teamTime(end) : '종일'} (서울)</time></dd></>}
          {current.start_date && <><dt>시작일</dt><dd>{teamDay(current.start_date)}</dd></>}
          <dt>작성자</dt><dd>{orphan ? '탈퇴한 팀원' : current.author_id ? memberLabel(project, current.author_id) : '알 수 없음'}</dd>
          {waiting && !movable && <><dt>진행 단계</dt><dd>{statusLabel(current.status)}</dd></>}
        </dl>
        <div className="st-line">
          {author ? <button disabled={pending} onClick={() => setEditing(current)}>할 일 수정</button> : <>
            {orphan && memberId && project.leader_id === memberId ? <button disabled={pending} onClick={() => {
              if (window.confirm('탈퇴한 작성자에게서 이 할 일을 인계받을까요?')) void update(() => handoverWork(project.id, current.id))
            }}>할 일 인계받기</button> : canContact && contact && <button disabled={pending} onClick={() => void contactMember(contact)}>
              {memberLabel(project, contact)}님과 채팅</button>}
            <small>{assigned ? '일정과 담당은 작성자만 바꿀 수 있어요.' : '작성자와 담당자만 작업 상태를 바꿀 수 있어요.'}</small>
          </>}
        </div>
        {waiting && current.detail && <p className="st-description"><SmartText text={current.detail} /></p>}
        {current.source_message_id && <TaskConversation key={current.source_message_id} project={project} sourceId={current.source_message_id} />}
      </details>
    </header>
  }
  return <TaskActivity {...{ memberId, project, task, pending, update, header }}>
    <TaskCoordination project={project} taskId={task.id} memberId={memberId} />
  </TaskActivity>
}

function TaskCoordination({ project, taskId, memberId }: { project: Project; taskId: string; memberId: string }) {
  const [data, setData] = useState<Snapshot>()
  const [unavailable, setUnavailable] = useState(false)
  useEffect(() => {
    if (!memberId) return
    let controller: AbortController | undefined
    function refresh() {
      controller?.abort()
      const request = controller = new AbortController()
      void coordinationApi(project.id, '', 'GET', undefined, request.signal).then(snapshot => {
        if (request.signal.aborted) return
        setData(snapshot)
        setUnavailable(false)
      }).catch(() => {
        if (request.signal.aborted) return
        setData(undefined)
        setUnavailable(true)
      })
    }
    refresh()
    const stop = observeVisibleRefresh(refresh)
    return () => { controller?.abort(); stop() }
  }, [memberId, project.id, taskId])
  return <aside className="tp-coordination" aria-label="팀 작업 조율">
    {data && <TaskDependencies {...{ data, project, taskId }} />}
    {unavailable && <small>연결된 할 일을 확인하지 못했어요.</small>}
    <a href={projectUrl(project, 'coordination/inbox')}>팀원에게 도움 요청 <span aria-hidden="true">→</span></a>
  </aside>
}

export function TaskDependencies({ data, project, taskId }: { data: Pick<Snapshot, 'works' | 'people' | 'dependencies'>; project: Project; taskId: string }) {
  const works = new Map(data.works.map(work => [work.id, work]))
  const people = new Map(data.people.map(person => [person.id, person.name]))
  const before = new Set(data.dependencies.filter(edge => edge.work_id === taskId).map(edge => edge.upstream_id))
  const after = new Set(data.dependencies.filter(edge => edge.upstream_id === taskId).map(edge => edge.work_id))
  const incomplete = [...before].flatMap(id => {
    const work = works.get(id)
    return work && work.state !== 'done' ? [work] : []
  })
  const downstream = [...after].flatMap(id => {
    const work = works.get(id)
    return work ? [work] : []
  })
  const link = (work: Snapshot['works'][number]) => <a href={projectUrl(project, 'work/' + encodeURIComponent(work.id))}>{work.title}</a>
  return <>
    {incomplete.length > 0 && <div className="tp-prerequisites"><strong>먼저 끝낼 일</strong>
      <ul>{incomplete.map(work => <li key={work.id}>{link(work)} <small>· 담당 {work.assignee_ids?.map(id => people.get(id) ?? memberLabel(project, id)).join(', ') || '미배정'}</small></li>)}</ul>
    </div>}
    {downstream.length > 0 && <div><strong>이 할 일 다음에</strong><ul>{downstream.map(work => <li key={work.id}>{link(work)}</li>)}</ul></div>}
  </>
}

function TaskConversation({ project, sourceId }: { project: Project; sourceId: string }) {
  const [conversation, setConversation] = useState<Awaited<ReturnType<typeof findTaskConversation>>>()
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState('')
  const request = useRef<AbortController | null>(null)
  const source = useRef<HTMLLIElement>(null)

  useEffect(() => () => request.current?.abort(), [])
  useLayoutEffect(() => {
    source.current?.focus()
  }, [conversation])

  async function load() {
    if (request.current) return
    const controller = new AbortController()
    request.current = controller
    setLoading(true)
    setError('')
    try {
      const result = await findTaskConversation(project, sourceId, controller.signal)
      if (!controller.signal.aborted) setConversation(result)
    } catch {
      if (!controller.signal.aborted) setError('원문 대화를 불러오지 못했어요.')
    } finally {
      request.current = null
      if (!controller.signal.aborted) setLoading(false)
    }
  }

  return <section className="st-source" aria-label="원문 대화">
    {!conversation && <button disabled={loading} onClick={() => void load()}>
      {error ? '원문 대화 다시 시도' : '원문 대화 보기'}
    </button>}
    {loading && <span role="status">대화를 찾는 중…</span>}
    {error && <p role="alert">{error}</p>}
    {conversation === null && <p role="status">접근 가능한 프로젝트 채팅에서 원문을 찾을 수 없어요.</p>}
    {conversation && <>
      <a href={projectUrl(project, 'rooms/' + conversation.roomId)}>채팅방 열기</a>
      <ol>
        {conversation.messages.map(message => <li key={message.id} data-original={message.id === sourceId}
          ref={message.id === sourceId ? source : undefined} tabIndex={message.id === sourceId ? -1 : undefined}>
          <strong>{message.sender?.username || '팀원'}{message.id === sourceId && ' · 원문'}</strong>
          <p>{message.content}</p>
        </li>)}
      </ol>
    </>}
  </section>
}
