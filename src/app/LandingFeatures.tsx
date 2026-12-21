import { shiftDay } from '../shared/dates'
import { Avatar } from '../shared/ui/Avatar'
import { CheckProgress } from '../submission/CheckProgress'
import { TaskDue } from '../tasks/TaskCard'
import { assigneeNames, type TaskEntry } from '../tasks/model'
import { teamDay } from '../tasks/taskDates'
import { checked, exampleChecks, total, uploads } from './landingExample'

const weekdayShort = ['일', '월', '화', '수', '목', '금', '토']

export function FeatureTasks({ entries }: { entries: TaskEntry[] }) {
  const today = teamDay()
  const rows = ['poster', 'print', 'photos'].map(id => entries.find(entry => entry.task.id === id))
    .filter((entry): entry is TaskEntry => Boolean(entry))
  const week = Array.from({ length: 7 }, (_, offset) => shiftDay(today, offset))
  const allTasks = entries.map(entry => entry.task)
  return <div className="feature-ui">
    <section className="feature-card feature-tasks-card" aria-label="할 일과 마감일 화면 예시">
      <div className="feature-head">
        <div><small>동네 기록 전시회</small><strong>할 일</strong></div>
        <span className="feature-seg" aria-hidden="true"><span>보드</span><span data-active="true">목록</span></span>
      </div>
      <ul className="feature-tasks">
        {rows.map(({ task, project }) => <li key={task.id}>
          <div className="feature-task-title"><small>#{task.work_number}</small><strong>{task.title}</strong></div>
          <div className="feature-task-meta">
            <span className="feature-assignee"><Avatar name={assigneeNames(project, task)} />{assigneeNames(project, task)}</span>
            <TaskDue task={task} />
          </div>
          <span className="preview-state" data-status={task.status}>{task.status}</span>
        </li>)}
      </ul>
      <div className="feature-week" aria-label="오늘부터 7일간의 마감일">
        <div className="feature-week-head"><span>마감일</span><span>오늘부터 7일</span></div>
        <ol>
          {week.map(day => {
            const date = new Date(day + 'T00:00:00Z')
            const due = allTasks.some(task => task.due === day)
            return <li key={day} data-today={day === today || undefined} data-due={due || undefined}>
              <span>{weekdayShort[date.getUTCDay()]}</span><b>{date.getUTCDate()}</b><i aria-hidden="true" />
            </li>
          })}
        </ol>
      </div>
    </section>
  </div>
}

export function FeatureRequests() {
  return <div className="feature-ui" aria-label="팀원 요청과 첨부 자료 화면 예시">
    <section className="feature-card feature-request" aria-label="팀원 요청">
      <div className="feature-head">
        <div><small>전시 포스터 디자인</small><strong>팀원 요청</strong></div>
      </div>
      <div className="feature-kinds" aria-hidden="true"><span data-active="true">도움 요청</span><span>담당 변경 요청</span></div>
      <dl className="feature-fields">
        <div><dt>받는 팀원</dt><dd><span className="feature-assignee"><Avatar name="정윤서" />정윤서</span></dd></div>
        <div><dt>도움이 필요한 내용</dt><dd>인쇄소에 보낼 최종 PDF가 맞는지 같이 확인해 주세요.</dd></div>
      </dl>
      <p className="feature-hint">도움을 수락해도 담당자는 바뀌지 않아요.</p>
    </section>
    <section className="feature-card feature-files" aria-label="첨부 자료">
      <div className="feature-head">
        <div><small>전시 포스터 디자인</small><strong>첨부 자료</strong></div>
      </div>
      <ul className="feature-file-list">
        {uploads.map(file => <li key={file.name}>
          <div><strong>{file.name}</strong><span>{file.review}</span></div><b>{file.order}</b>
        </li>)}
      </ul>
    </section>
  </div>
}

export function ExampleChecklist() {
  return <ul className="feature-check-list">
    {exampleChecks.map(item => <li key={item.title} data-done={item.done || undefined}>
      <span className="feature-check-mark" aria-hidden="true">{item.done ? '✓' : ''}</span>
      <div><strong>{item.title}</strong><small>{item.file}</small></div>
      <b>{item.note}</b>
    </li>)}
  </ul>
}

export function FeatureChecks() {
  return <div className="feature-ui" aria-label="완료 점검 화면 예시">
    <section className="feature-card feature-checks" aria-label="완료 점검">
      <div className="feature-head">
        <div><small>동네 기록 전시회</small><strong>완료 점검 <span>{checked}/{total}</span></strong></div>
      </div>
      <CheckProgress passed={checked} total={total} />
      <ExampleChecklist />
    </section>
  </div>
}
