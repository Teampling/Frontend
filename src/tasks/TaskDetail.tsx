import { useRef, useState } from 'react'
import { changeWorkStatus } from '../api/work'
import { useAuth } from '../app/AuthProvider'
import { statuses } from '../data'
import type { Project, Status } from '../data'
import { projectUrl } from '../shared/navigation'
import { useListState } from '../shared/storage'
import { Empty } from '../shared/ui/Content'
import { assigneeNames } from './model'
import { TaskEditor } from './TaskEditor'

export function TaskDetail({ project, taskId, reload, returnTo }: { project: Project; taskId: string; returnTo?: string; reload: () => Promise<void> }) {
  const memberId = useAuth().member?.id
  const [editing, setEditing] = useListState('task-editing-' + memberId + '/' + project.id + '/' + taskId, false)
  const editButton = useRef<HTMLButtonElement>(null)
  const [feedback, setFeedback] = useState('')
  const [moving, setMoving] = useState(false)
  const moveLock = useRef(false)
  const task = project.tasks.find(item => item.id === taskId)

  const canEdit = Boolean(memberId && task?.author_id === memberId)

  async function refreshAfterSave() {
    try {
      await reload()
    } catch {
      setFeedback('변경을 저장했지만 화면을 새로 불러오지 못했습니다.')
    }
  }

  async function changeStatus(status: Status) {
    if (!task || !canEdit || moveLock.current) return
    moveLock.current = true
    setMoving(true)
    setFeedback('')
    try {
      await changeWorkStatus(project.id, task.id, status)
      await refreshAfterSave()
    } catch (error) {
      setFeedback(error instanceof Error ? error.message : '업무 상태를 변경하지 못했습니다.')
    } finally {
      moveLock.current = false
      setMoving(false)
    }
  }

  return <section className="task-detail">
    <div className="task-detail-toolbar">
      <a className="task-back" href={returnTo ?? projectUrl(project, 'work')}>
        {returnTo === '#tasks' ? '← 내 할 일' : returnTo === '#home' ? '← 홈' : returnTo?.endsWith('/overview') ? '← 프로젝트 개요' : '← 프로젝트 할 일'}
      </a>
      {canEdit &&
        <button ref={editButton} onClick={() => setEditing(true)} aria-expanded={editing}>업무 수정</button>}
    </div>
    {task ? <>
      <dl className="task-detail-meta">
        <div><dt>프로젝트</dt><dd>{project.name}</dd></div>
        <div><dt>담당자</dt><dd>{assigneeNames(project, task)}</dd></div>
        <div><dt>시작일</dt><dd>{task.start_date || '기록 없음'}</dd></div>
        <div><dt>마감일</dt><dd>{task.due ? <time dateTime={task.due}>{task.due}</time> : '기한 없음'}</dd></div>
        <div><dt>상태</dt><dd>{canEdit ?
          <select className="status" data-status={task.status} aria-label="업무 상태 변경" value={task.status} onChange={event => { void changeStatus(event.target.value as Status) }} disabled={editing || moving}>{statuses.map(status => <option key={status}>{status}</option>)}</select> : task.status}</dd></div>
      </dl>
      <p className="status-feedback" role="status">{feedback}</p>
      {editing && canEdit && <TaskEditor project={project} task={task} onClose={() => {
        setEditing(false)
        editButton.current?.focus()
      }} onSaved={async () => {
        setEditing(false)
        await refreshAfterSave()
        editButton.current?.focus()
      }} onDeleted={async () => {
        setEditing(false)
        await refreshAfterSave()
        location.hash = returnTo ?? projectUrl(project, 'work')
      }} />}
      {!editing && <section className="task-description" aria-labelledby="task-description-heading">
        <h2 id="task-description-heading">업무 내용</h2>
        <p className={task.detail?.trim() ? undefined : 'muted'}>{task.detail?.trim() || '등록된 업무 내용이 없어요.'}</p>
      </section>}
    </> : <Empty>업무를 찾을 수 없어요. 프로젝트 할 일에서 다른 업무를 선택하세요.</Empty>}
  </section>
}
