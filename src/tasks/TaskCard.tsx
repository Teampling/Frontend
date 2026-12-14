import type { DragEvent } from 'react'
import { statuses, type Status, type Task } from '../data'
import type { RouteLinkClick } from '../shared/navigation'
import { Avatar } from '../shared/ui/Avatar'
import { Icon } from '../shared/ui/Icon'
import { assigneeNames, canMove, laneOf, memberLabel, statusLabel, taskLinkId, taskUrl, type TaskEntry } from './model'
import { TaskThumbnail } from './TaskThumbnail'
import { reviewLabel, taskLabel } from './taskReview'
import { taskDeadline, timedEnd, teamTime } from './taskDates'

export function TaskDue({ task, full = false }: { task: Task; full?: boolean }) {
  if (!task.due) return <span>기한 없음</span>
  const info = taskDeadline(task)
  const end = timedEnd(task)
  const time = end ? teamTime(end) : ''
  return <time dateTime={end || task.due} title={`${task.due} ${time || '종일'} (서울)`} data-deadline={info?.kind}>
    {full ? task.due : info?.label ?? task.due.slice(5).replace('-', '.')}
    {time && ` · ${time}${full ? ' (서울)' : ''}`}
    {full && !time && task.all_day && ' · 종일 (서울)'}
    {full && info && ` · ${info.label}`}
  </time>
}

export function StatusPicker({ task, memberId, pending, onChange, compact }: {
  task: Task; memberId?: string; pending: boolean; onChange: (status: Status) => void; compact?: boolean
}) {
  return <span className={compact ? 'st-move' : 'st-state'}>
    {compact && <Icon name="more" size={19} />}
    <select disabled={pending} aria-label={task.title + ' 상태'} value={task.status} onChange={e => onChange(e.target.value as Status)}>
      {statuses.filter(state => state === task.status || canMove(task, memberId, state)).map(state => <option key={state} value={state}>{statusLabel(state)}{state !== task.status && (state === '완료' ? '로 이동' : '으로 이동')}</option>)}
    </select>
  </span>
}

export function TaskCard({ entry, view, personal, memberId, pending, onTaskLink, onMove, onDrag, endDrag }: {
  entry: TaskEntry; view: 'board' | 'list' | 'cal'; personal: boolean; memberId?: string; pending: boolean
  onTaskLink: RouteLinkClick; onMove: (status: Status) => void; onDrag: (event: DragEvent) => void; endDrag: () => void
}) {
  const { task, project } = entry
  const movable = canMove(task, memberId)
  const names = assigneeNames(project, task)
  const ids = task.assignee_ids ?? []
  const author = project.member_records?.find(member => member.id === task.author_id)
  const link = taskUrl(project, task)
  const title = <a draggable={false} id={taskLinkId(project, task)} href={link} onClick={onTaskLink}
    aria-current={globalThis.location?.hash === link ? 'page' : undefined}>{task.title}</a>
  const lane = laneOf(task)
  const status = movable ? <StatusPicker task={task} memberId={memberId} pending={pending} onChange={onMove} compact={view === 'board'} /> : <span>{lane}</span>
  const people = <span className="st-assignees" title={names}>
    {ids.slice(0, 3).map(id => <Avatar key={id} name={memberLabel(project, id)} src={project.member_records?.find(m => m.id === id)?.profile_url} />)}
    <span>{ids.length ? names : task.assignee || '담당 지정 필요'}</span>
  </span>
  const review = reviewLabel(task)
  const label = taskLabel(task, '할 일')
  const rowTitle = <>{title}<small>{label}{personal && ` · ${project.name}`}</small>
    {review && <small className="st-row-review" data-review={task.review_status}>{review}</small>}
  </>
  if (view === 'list') return <article className="st-row" data-lane={lane} role="row">
    <div role="cell">{rowTitle}</div>
    <div role="cell"><TaskDue task={task} /></div>
    <div role="cell">{people}</div>
    <div role="cell">{status}</div>
  </article>
  if (view === 'cal') return <article className="st-row" data-lane={lane}>
    <div>{rowTitle}</div>
    <TaskDue task={task} />{people}{status}
  </article>
  return <article className="st-card" data-lane={lane} draggable={movable && !pending} onDragStart={onDrag} onDragEnd={endDrag}>
    {task.preview_id && <TaskThumbnail projectId={project.id} workId={task.id} attachmentId={task.preview_id} />}
    <div className="st-body">
      <div className="st-meta">
        <span>{personal ? project.name : author ? `${author.username} 작성` : '할 일'}</span>
        {(label !== '할 일' || personal || author) && <small>{label}</small>}
        {movable && status}
      </div>
      <h3>{title}</h3>
      {review && <small className="st-row-review" data-review={task.review_status}>{review}</small>}
      {task.detail && task.detail !== task.title && <p>{task.detail}</p>}
      {!!task.checklist_total && <div className="st-progress"><progress aria-label="체크리스트" value={task.checklist_done ?? 0} max={task.checklist_total} />
        {task.checklist_done ?? 0} / {task.checklist_total}</div>}
      <div className="st-foot">
        <span><Icon name="cal" size={15} /><TaskDue task={task} /></span>
        {!!task.comment_count && <span aria-label={`댓글 ${task.comment_count}건`}><Icon name="chat" size={15} />{task.comment_count}</span>}
        {!!task.attachment_count && <span aria-label={`첨부 ${task.attachment_count}건`}><Icon name="clip" size={15} />{task.attachment_count}</span>}
        {people}
      </div>
    </div>
  </article>
}