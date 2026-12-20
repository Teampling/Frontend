import type { DragEvent } from 'react'
import { statuses, type Status, type Task } from '../data'
import type { RouteLinkClick } from '../shared/navigation'
import { Avatar } from '../shared/ui/Avatar'
import { Icon } from '../shared/ui/Icon'
import { assigneeNames, canMove, laneOf, memberLabel, statusLabel, taskLinkId, taskStatusLabel, taskUrl, type TaskEntry } from './model'
import { TaskThumbnail } from './TaskThumbnail'
import { reviewLabel, taskLabel } from './taskReview'
import { formatKoreanDate, taskDeadline, timedEnd } from './taskDates'

export function TaskDue({ task, full = false }: { task: Task; full?: boolean }) {
  if (!task.due) return <span>마감일 없음</span>
  const info = taskDeadline(task)
  const end = timedEnd(task)
  const date = formatKoreanDate(end || task.due, { time: Boolean(end) })
  const urgent = info && (info.kind !== 'upcoming' || info.days <= 1)
  return <time dateTime={end || task.due} data-deadline={info?.kind}>
    {date}
    {full && !end && task.all_day && ' · 종일'}
    {full && ' (한국 시간)'}
    {info && (full || urgent) && ` · ${info.label}`}
  </time>
}

export function StatusPicker({ task, memberId, pending, onChange, compact, stage }: {
  task: Task; memberId?: string; pending: boolean; onChange: (status: Status) => void; compact?: boolean; stage?: boolean
}) {
  return <span className={compact ? 'st-move' : 'st-state'}>
    <select disabled={pending} aria-label={task.title + (stage ? ' 진행 단계' : ' 상태')} value={task.status} onChange={e => onChange(e.target.value as Status)}>
      {statuses.filter(state => state === task.status || canMove(task, memberId, state)).map(state => <option key={state} value={state}>{statusLabel(state)}{state !== task.status && (state === '완료' ? '로 이동' : '으로 이동')}</option>)}
    </select>
  </span>
}

type CardProps = { entry: TaskEntry; view: 'board' | 'list' | 'cal' } & ({
  preview?: never; personal: boolean; memberId?: string; moveLocked: boolean; pending: boolean; dragging?: boolean
  onTaskLink: RouteLinkClick; onMove: (status: Status) => void; onDrag: (event: DragEvent) => void; endDrag: () => void
} | {
  preview: { selected: boolean; open: () => void }
})

export function TaskCard(props: CardProps) {
  const { entry, view, preview } = props
  const live = props.preview ? undefined : props
  const memberId = live?.memberId
  const personal = live?.personal
  const { task, project } = entry
  const movable = canMove(task, memberId)
  const names = assigneeNames(project, task)
  const ids = task.assignee_ids ?? []
  const author = project.member_records?.find(member => member.id === task.author_id)
  const link = taskUrl(project, task)
  const lane = laneOf(task)
  const requested = task.review_status === 'requested'
  const changes = task.status !== '완료' && task.review_status === 'changes'
  const inReview = requested || changes
  const action = requested ? memberId && task.reviewer_id === memberId ? '검토하러 가기' : '검토 요청 보기' : changes ? '수정 요청 보기' : ''
  const title = preview ? <button type="button" className="preview-open" aria-pressed={preview.selected}
    onClick={preview.open}>{task.title}</button> : <a draggable={false} id={taskLinkId(project, task)} href={link} onClick={live?.onTaskLink}
    aria-current={globalThis.location?.hash === link ? 'page' : undefined}>{task.title}
    {action && <span className="st-review-cta">{action}</span>}
  </a>
  const status = preview ? <span className="preview-state" data-status={task.status}>{task.status}</span> : live && movable
    ? <StatusPicker task={task} memberId={memberId} pending={live.moveLocked} onChange={live.onMove} compact={view === 'board'} stage={inReview} />
    : <span>{taskStatusLabel(task)}</span>
  const reviewSummary = inReview && <small className="st-review-next" data-review={task.review_status}>
    {preview ? taskStatusLabel(task) : requested ? '승인 후에만 완료할 수 있어요.' : '수정한 뒤 다시 검토를 요청해야 해요.'}
    {!preview && requested && movable && ' 진행 단계를 바꿔도 검토 요청은 유지돼요.'}
  </small>
  const people = <span className="st-assignees" title={names}>
    {ids.slice(0, 3).map(id => <Avatar key={id} name={memberLabel(project, id)} src={project.member_records?.find(m => m.id === id)?.profile_url} />)}
    {ids.length > 3 && <span className="avatar st-more-people" aria-hidden="true">+{ids.length - 3}</span>}
    <span>{ids.length > 1 ? `${memberLabel(project, ids[0])} 외 ${ids.length - 1}명`
      : ids.length ? names : task.assignee || '담당 지정 필요'}</span>
  </span>
  const review = task.review_status === 'approved' ? reviewLabel(task) : undefined
  const label = taskLabel(task, '할 일')
  const rowTitle = <>{title}<small>{label}{personal && ` · ${project.name}`}</small>
    {review && <small className="st-row-review" data-review={task.review_status}>{review}</small>}
  </>
  if (view === 'list') return <article className="st-row" data-lane={lane} role="row">
    <div role="cell">{rowTitle}</div>
    <div role="cell"><TaskDue task={task} /></div>
    <div role="cell">{people}</div>
    <div role="cell">{inReview && movable && <small className="st-row-review">{taskStatusLabel(task)}</small>}{status}{reviewSummary}</div>
  </article>
  if (view === 'cal') return <article className="st-row" data-lane={lane}>
    <div>{rowTitle}</div>
    <TaskDue task={task} />{people}<div>{inReview && movable && <small className="st-row-review">{taskStatusLabel(task)}</small>}{status}{reviewSummary}</div>
  </article>
  const draggable = !!live && movable && !live.moveLocked
  return <article className="st-card" data-lane={lane} draggable={draggable} data-dragging={live?.dragging || undefined} aria-busy={live?.pending || undefined}
    onDragStart={draggable ? live.onDrag : undefined} onDragEnd={live?.endDrag}>
    {!preview && task.preview_id && <TaskThumbnail projectId={project.id} workId={task.id} attachmentId={task.preview_id} />}
    <div className="st-body">
      <div className="st-meta">
        <span>{personal ? project.name : author ? `${author.username} 작성` : '할 일'}</span>
        {(label !== '할 일' || personal || author) && <small>{label}</small>}
        {draggable && <i aria-hidden="true" className="st-grip" />}
        {(preview || movable) && status}
      </div>
      <h3>{title}</h3>
      {inReview && <small className="st-row-review" data-review={task.review_status}>{taskStatusLabel(task)}</small>}
      {reviewSummary}
      {review && <small className="st-row-review" data-review={task.review_status}>{review}</small>}
      {task.detail && task.detail !== task.title && <p>{task.detail}</p>}
      {!!task.checklist_total && <div className="st-progress"><progress aria-label="체크리스트" value={task.checklist_done ?? 0} max={task.checklist_total} />
        {task.checklist_done ?? 0} / {task.checklist_total}</div>}
      <div className="st-foot">
        <span>{!preview && <Icon name="cal" size={15} />}<TaskDue task={task} /></span>
        {!!task.comment_count && <span aria-label={`댓글 ${task.comment_count}건`}><Icon name="chat" size={15} />{task.comment_count}</span>}
        {!!task.attachment_count && <span aria-label={`첨부 ${task.attachment_count}건`}><Icon name="clip" size={15} />{task.attachment_count}</span>}
        {people}
      </div>
    </div>
  </article>
}
