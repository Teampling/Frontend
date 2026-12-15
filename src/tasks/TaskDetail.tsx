import { useEffect, useLayoutEffect, useRef, useState } from 'react'
import { openDirectRoom } from '../api/messaging'
import { changeWorkStatus, handoverWork } from '../api/work'
import { useAuth } from '../app/AuthProvider'
import type { Project, Task } from '../data'
import { projectUrl } from '../shared/navigation'
import { projectMembers } from '../shared/project'
import { Empty } from '../shared/ui/Content'
import { Icon } from '../shared/ui/Icon'
import { SmartText } from '../shared/ui/SmartText'
import { canMove, findTaskConversation, laneOf, memberLabel } from './model'
import { StatusPicker, TaskDue } from './TaskCard'
import { TaskActivity } from './TaskActivity'
import { reviewLabel, taskLabel } from './taskReview'
import { TaskEditor } from './TaskEditor'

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
  const [editing, setEditing] = useState(false)
  const [feedback, setFeedback] = useState('')
  const [pending, setPending] = useState(false)
  const edit = useRef<HTMLButtonElement>(null)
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
  const owner = Boolean(memberId && task.author_id === memberId)

  async function refresh() {
    try { await reload() } catch { setFeedback('저장했지만 화면을 새로 불러오지 못했어요.') }
  }
  async function update(request: () => Promise<unknown>) {
    if (lock.current) return false
    lock.current = true
    setFeedback('')
    setPending(true)
    try {
      await request()
      await refresh()
      return true
    } catch (error) {
      setFeedback(error instanceof Error ? error.message : '변경하지 못했어요.')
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
    setEditing(false)
    requestAnimationFrame(() => edit.current?.focus())
  }
  if (editing && owner) return <TaskEditor project={project} task={task} onClose={close}
    onSaved={async () => { close(); await refresh() }} onDeleted={async () => { await refresh(); location.hash = back }} />
  const metadata = (task: Task, waiting: boolean) => {
    const owner = Boolean(memberId && task.author_id === memberId)
    const assigned = Boolean(memberId && task.assignee_ids?.includes(memberId))
    const orphan = Boolean(project.member_records && !projectMembers(project).some(m => m.id === task.author_id))
    const contact = orphan ? project.leader_id : task.author_id
    const canContact = Boolean(memberId && contact && memberId !== contact)
    return <>
    <div className="st-line st-detail-top">
      <strong data-lane={laneOf(task)}>{laneOf(task)}</strong>
      {canMove(task, memberId) && <StatusPicker task={task} memberId={memberId} pending={pending} onChange={status => {
        if (status !== task.status && canMove(task, memberId, status)) void update(() => changeWorkStatus(project.id, task.id, status))
      }} compact />}
      <small>{taskLabel(task, '할 일')}</small>
      {task.review_status === 'approved' && <small className="st-row-review" data-review={task.review_status}>{reviewLabel(task)}</small>}
      {task.review_status === 'approved' && task.status !== '완료' && canMove(task, memberId, '완료') &&
        <button ref={completion} className="st-primary" disabled={pending} onClick={() => void update(() => changeWorkStatus(project.id, task.id, '완료'))}>할 일 완료로 이동</button>}
      {owner && <button ref={edit} disabled={pending} onClick={() => setEditing(true)}>할 일 수정</button>}
    </div>
    {waiting ? <p className="tp-full-title">{task.title}</p> : <h2>{task.title}</h2>}
    <dl className="st-facts">
      <dt>담당</dt><dd>{task.assignee_ids?.length ? task.assignee_ids.map(id => memberLabel(project, id)).join(', ') : task.assignee || '담당 지정 필요'}</dd>
      <dt>마감</dt><dd><TaskDue task={task} full /></dd>
      {task.reviewer_id && <><dt>검토자</dt><dd>{memberLabel(project, task.reviewer_id)}</dd></>}
      <dt>작성자</dt><dd>{orphan ? '탈퇴한 팀원' : task.author_id && memberLabel(project, task.author_id)}</dd>
      <dt>프로젝트</dt><dd>{project.name}</dd>
      {task.start_date && <><dt>시작일</dt><dd>{task.start_date}</dd></>}
    </dl>
    {!owner && <div className="st-permission">
      {assigned ? '일정과 담당은 작성자만 바꿀 수 있어요.' : '작성자와 담당자만 상태를 바꿀 수 있어요.'}{' '}
      {orphan && memberId && project.leader_id === memberId ? <button disabled={pending} onClick={() => {
        if (window.confirm('탈퇴한 작성자에게서 이 할 일을 인계받을까요?')) void update(() => handoverWork(project.id, task.id))
      }}>할 일 인계받기</button> : canContact && <button disabled={pending} onClick={() => void contactMember(contact)}>
        {orphan ? '팀장에게 인계 요청' : '작성자에게 문의'}</button>}
    </div>}
    {task.source_message_id && <TaskConversation key={task.source_message_id} project={project} sourceId={task.source_message_id} />}
    {task.detail && <p className="st-description"><SmartText text={task.detail} /></p>}
    </>
  }
  const notice = feedback && <p role="alert">{feedback}</p>
  return <TaskActivity {...{ memberId, project, task, pending, update }} metadata={(current, waiting) => waiting
    ? <details className="tp-detail-meta"><summary>할 일 정보</summary>{metadata(current, true)}</details>
    : metadata(current, false)}>{notice}</TaskActivity>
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
