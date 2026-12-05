import { useRef } from 'react'
import { currentMemberId, statuses, workStates } from '../data'
import type { Project, Status } from '../data'
import { projectUrl } from '../shared/navigation'
import type { UpdateProject } from '../shared/project'
import { useListState } from '../shared/storage'
import { Empty } from '../shared/ui/Content'
import { assigneeNames } from './model'
import { TaskEditor } from './TaskEditor'

export function TaskDetail({ project, taskId, update, returnTo }: { project: Project; taskId: string; returnTo?: string; update: UpdateProject }) {
  const [editing, setEditing] = useListState('task-editing-' + project.id + '/' + taskId, false)
  const editButton = useRef<HTMLButtonElement>(null)
  const task = project.tasks.find(item => item.id === taskId)

  return <section className="task-detail">
    <div className="task-detail-toolbar">
      <a className="task-back" href={returnTo ?? projectUrl(project, 'work')}>
        {returnTo === '#tasks' ? '← 내 할 일' : returnTo === '#home' ? '← 홈' : returnTo?.endsWith('/overview') ? '← 프로젝트 개요' : '← 프로젝트 할 일'}
      </a>
      {task?.author_id === currentMemberId &&
        <button ref={editButton} onClick={() => setEditing(true)} aria-expanded={editing}>업무 수정</button>}
    </div>
    {task ? <>
      <dl className="task-detail-meta">
        <div><dt>프로젝트</dt><dd>{project.name}</dd></div>
        <div><dt>담당자</dt><dd>{assigneeNames(project, task)}</dd></div>
        <div><dt>시작일</dt><dd>{task.start_date || '기록 없음'}</dd></div>
        <div><dt>마감일</dt><dd>{task.due ? <time dateTime={task.due}>{task.due}</time> : '기한 없음'}</dd></div>
        <div><dt>상태</dt><dd>{task.author_id === currentMemberId ?
          <select className="status" data-status={task.status} aria-label="업무 상태 변경" value={task.status} onChange={event => {
            const status = event.target.value as Status
            update(project.id, value => ({ ...value, tasks: value.tasks.map(item => item.id === task.id ? { ...item, status, state: workStates[status] } : item) }))
          }} disabled={editing}>{statuses.map(status => <option key={status}>{status}</option>)}</select> : task.status}</dd></div>
      </dl>
      {editing && task.author_id === currentMemberId && <TaskEditor project={project} task={task} update={update} onClose={() => {
        setEditing(false)
        editButton.current?.focus()
      }} onDelete={() => {
        if (!update(project.id, value => ({ ...value, tasks: value.tasks.filter(item => item.id !== task.id) }))) return false
        setEditing(false)
        location.hash = returnTo ?? projectUrl(project, 'work')
        return true
      }} />}
      {!editing && <section className="task-description" aria-labelledby="task-description-heading">
        <h2 id="task-description-heading">업무 내용</h2>
        <p className={task.detail?.trim() ? undefined : 'muted'}>{task.detail?.trim() || '등록된 업무 내용이 없어요.'}</p>
      </section>}
    </> : <Empty>업무를 찾을 수 없어요. 프로젝트 할 일에서 다른 업무를 선택하세요.</Empty>}
  </section>
}
