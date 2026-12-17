import { useEffect, useLayoutEffect, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { openDirectRoom } from '../api/messaging'
import { apiErrorMessage } from '../api/client'
import { changeWorkStatus, handoverWork } from '../api/work'
import { useAuth } from '../app/AuthProvider'
import { originalWorkUrl } from '../coordination/routes'
import { BlockedWork, dependencyGraph, type DependencyData } from '../coordination/taskDependencies'
import { statuses, type Project, type Status, type Task } from '../data'
import { projectUrl } from '../shared/navigation'
import { projectMembers } from '../shared/project'
import { Empty } from '../shared/ui/Content'
import { Icon } from '../shared/ui/Icon'
import { SmartText } from '../shared/ui/SmartText'
import { canMove, contributor, findTaskConversation, memberLabel, statusLabel } from './model'

import { CoordinationPanel } from '../coordination/CoordinationPanel'
import { Requests } from '../coordination/WorkCoordination'
import { LeaderDependencies } from '../coordination/Prerequisites'
import { TaskActivity } from './TaskActivity'
import { taskLabel } from './taskReview'
import { TaskEditor } from './TaskEditor'
import { formatKoreanDate, taskDeadline, timedEnd } from './taskDates'
import './taskDetail.css'

type Props = { project: Project; taskId: string; focusId?: string; returnTo?: string; reload: () => Promise<void> }

export function TaskDetail({ project, taskId, reload, returnTo, focusId }: Props) {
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
    : returnTo?.endsWith('/requests') ? '도움과 인계 내역' : returnTo?.endsWith('/overview') ? '프로젝트 개요' : returnTo?.endsWith('/resources') ? '자료' : '프로젝트 할 일'
  return <section className="st-detail">
    <a className="st-back" href={back}><Icon name="back" size={17} />{previous}</a>
    {task ? <Details key={`${memberId}/${project.id}/${taskId}`} {...{ memberId, project, task, reload, back, focusId }} />
      : <Empty>할 일을 찾을 수 없어요. 프로젝트에서 다른 할 일을 선택하세요.</Empty>}
  </section>
}

function Details({ memberId, project, task, reload, back, focusId }: Pick<Props, 'project' | 'reload' | 'focusId'> & {
  task: Task; memberId: string; back: string
}) {
  const [editing, setEditing] = useState<Task>()
  const [feedback, setFeedback] = useState('')
  const [pending, setPending] = useState(false)
  const metadata = useRef<HTMLHeadingElement>(null)
  const restoreFocus = useRef(false)
  const lock = useRef(false)
  const mounted = useRef(false)
  useEffect(() => {
    mounted.current = true
    return () => { mounted.current = false }
  }, [])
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
  function move(current: Task, busy: boolean, refreshCurrent: () => Promise<void>, status: Status) {
    if (busy || status === current.status || !canMove(current, memberId, status)) return
    return update(async () => {
      await changeWorkStatus(project.id, current.id, status)
      await refreshCurrent()
      window.dispatchEvent(new Event('teampling:activity'))
    })
  }
  function header(current: Task, waiting: boolean, titleId: string) {
    const assignees = current.assignee_ids?.length ? current.assignee_ids.map(id => memberLabel(project, id)).join(', ')
      : current.assignee || '미배정'
    const deadline = taskDeadline(current)
    return <header className="tp-task-heading">
      <div className="tp-task-eyebrow"><small>{taskLabel(current, '할 일')}</small>
        <span className="tp-task-state" data-current-review={waiting || undefined}>
          {current.status === '완료' ? '완료' : waiting ? '검토 대기' : current.review_status === 'changes' ? '수정 요청'
            : current.review_status === 'approved' ? '검토 완료' : statusLabel(current.status)}
        </span>
      </div>
      <h2 id={titleId} tabIndex={-1}>{current.title}</h2>
      <p className="tp-quick-facts"><span>담당 · {assignees}</span><span aria-hidden="true"> · </span>
        {current.due ? <time dateTime={timedEnd(current) ?? current.due} data-deadline={deadline?.kind}>
          {formatKoreanDate(timedEnd(current) ?? current.due, { time: Boolean(timedEnd(current)) })}
          {deadline && ` · ${deadline.label}`}
        </time> : '마감일 없음'}</p>
      {feedback && <p role="alert">{feedback}</p>}
    </header>
  }
  function overview(current: Task, blocked: boolean) {
    const editable = contributor(current, memberId)
    const author = Boolean(memberId && current.author_id === memberId)
    const orphan = Boolean(current.author_id && project.member_records && !projectMembers(project).some(m => m.id === current.author_id))
    const contact = orphan ? project.leader_id : current.author_id
    const canContact = Boolean(memberId && contact && memberId !== contact)
    const end = timedEnd(current)
    return <section className="tp-detail-meta" aria-label="할 일 정보">
      <h3 ref={metadata} tabIndex={-1}>할 일 정보</h3>
      {current.detail && <p className="st-description"><SmartText text={current.detail} /></p>}
      <dl className="st-facts">
        {current.due && <><dt>정확한 마감</dt><dd><time dateTime={end ?? current.due}>{formatKoreanDate(end ?? current.due, { time: Boolean(end) })}{end ? '' : ' · 종일'} (한국 시간)</time></dd></>}
        {current.start_date && <><dt>시작일</dt><dd>{formatKoreanDate(current.start_date)}</dd></>}
        <dt>작성자</dt><dd>{orphan ? '탈퇴한 팀원' : current.author_id ? memberLabel(project, current.author_id) : '알 수 없음'}</dd>
      </dl>
      <div className="st-line">
        {editable && <button disabled={blocked} onClick={() => setEditing(current)}>할 일 수정</button>}
        {!author && <>
          {orphan && memberId && project.leader_id === memberId ? <button disabled={pending} onClick={() => {
            if (window.confirm('탈퇴한 작성자에게서 이 할 일을 인계받을까요?')) void update(() => handoverWork(project.id, current.id))
          }}>할 일 인계받기</button> : canContact && contact && <button disabled={pending} onClick={() => void contactMember(contact)}>
            {memberLabel(project, contact)}님과 채팅</button>}
        </>}
      </div>
      {!author && <p className="tp-muted">{!editable && '할 일은 작성자와 담당자만 수정할 수 있어요. '}삭제와 담당자 배정은 작성자만 할 수 있어요.</p>}
      {current.source_message_id && <TaskConversation key={current.source_message_id} project={project} sourceId={current.source_message_id} />}
    </section>
  }
  function stage(current: Task, busy: boolean, refreshCurrent: () => Promise<void>, canComplete: boolean) {
    const movable = canMove(current, memberId)
    return <section className="tp-task-stage" aria-label="진행 단계">
      <h3>진행 단계</h3>
      {movable ? <span className="st-state"><select disabled={busy} value={current.status}
        aria-label={current.title + ' 진행 단계'} onChange={event => move(current, busy, refreshCurrent, event.target.value as Status)}>
        {statuses.filter(status => status === current.status || canMove(current, memberId, status) && (status !== '완료' || canComplete))
          .map(status => <option key={status} value={status}>{statusLabel(status)}</option>)}
      </select></span> : <><p>{statusLabel(current.status)}</p><small>작성자와 담당자만 진행 단계를 바꿀 수 있어요.</small></>}
    </section>
  }
  return <TaskActivity {...{ memberId, project, task, pending, update, header, overview, stage }}
    complete={(current, busy, refreshCurrent) => move(current, busy, refreshCurrent, '완료')}
    coordination={(current, summary) => <TaskCoordination {...{ project, memberId, reload, focusId, summary }} task={current} />} />
}

function TaskCoordination({ project, memberId, task, reload, focusId, summary }: Pick<Props, 'project' | 'reload' | 'focusId'> & {
  memberId: string; task: Task; summary: HTMLDivElement | null
}) {
  const compose = focusId === 'compose'
  const completed = task.status === '완료'
  return <section className="tp-coordination" aria-label="도움 요청과 인계 제안, 할 일 순서">
    <CoordinationPanel projectId={project.id} reload={reload} focusId={focusId}>
      {({ data, save, saving }) => <>
        {summary && createPortal(<section className="tp-coordination">
          <h3>먼저 끝낼 일</h3>
          <TaskDependencies {...{ data, project, completed }} taskId={task.id} />
        </section>, summary)}
        {project.leader_id === memberId && !contributor(task, memberId) &&
          <LeaderDependencies project={project} taskId={task.id} />}
        {focusId && !compose && !data.requests.some(item => item.id === focusId && item.work_id === task.id) &&
          <p role="status">이 요청은 더 이상 확인할 수 없어요.</p>}
        <Requests {...{ data, save, saving, memberId, compose }} workId={task.id} projectId={project.id} />
      </>}
    </CoordinationPanel>
  </section>
}

export function TaskDependencies({ data, project, taskId, completed }: { data: DependencyData; project: Project; taskId: string; completed?: boolean }) {
  const graph = dependencyGraph(data)
  const upstream = graph.before.get(taskId) ?? []
  const recorded = completed ? upstream : upstream.filter(id => graph.works.get(id)?.state === 'done')
  const downstream = graph.after.get(taskId) ?? []
  return <>
    {!upstream.length && <small>먼저 끝낼 일로 연결된 할 일이 없어요.</small>}
    {!completed && <BlockedWork graph={graph} projectId={project.id} workId={taskId} />}
    {!!recorded.length && <div><small>{completed ? '연결된 기록' : '연결된 완료 기록'}</small><ul>{recorded.map(id => <li key={id}>
      <a href={originalWorkUrl(project.id, id)}>{graph.works.get(id)?.title}</a> · {graph.works.get(id)?.state === 'done' ? '완료' : '미완료'}
    </li>)}</ul></div>}
    {downstream.length > 0 && <div><strong>이 할 일 다음에</strong><ul>{downstream.map(id => <li key={id}>
      <a href={originalWorkUrl(project.id, id)}>{graph.works.get(id)?.title}</a>
    </li>)}</ul></div>}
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