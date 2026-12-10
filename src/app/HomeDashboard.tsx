import type { Notice, Project } from '../data'
import { ProjectRows } from '../projects/ProjectList'
import { previewAttention, prioritizeDeadlines } from '../shared/deadlines'
import { projectUrl } from '../shared/navigation'
import type { RouteLinkClick } from '../shared/navigation'
import { LoadingSkeleton } from '../shared/ui/LoadingSkeleton'
import { Empty, Heading } from '../shared/ui/Content'
import { taskKey, taskLinkId, taskUrl } from '../tasks/model'
import type { TaskEntry } from '../tasks/model'

export function HomeDashboard({ projects, mine, workLoading, notices, noticesLoading, noticesError, retryNotices, onOpen }: {
  projects: Project[]; mine?: TaskEntry[]; workLoading: boolean; onOpen: RouteLinkClick
  notices?: { projectId: string; notice: Notice }[]; noticesLoading: boolean; noticesError: string; retryNotices: () => Promise<void>
}) {
  const { attention, upcoming } = prioritizeDeadlines(mine ?? [], entry => entry.task)
  const groups = [
    { key: 'attention', label: '기한이 지났거나 오늘 마감', rows: previewAttention(attention, upcoming.length ? 3 : 5) },
    { key: 'upcoming', label: '다가오는 마감', rows: upcoming.slice(0, Math.max(2, 5 - attention.length)) },
  ]
  return <div className="home-dashboard">
    <section className="home-priority">
      <Heading title="다음에 할 일"><a href="#tasks">내 할 일 전체</a></Heading>
      {!mine && workLoading && <LoadingSkeleton variant="list" label="내 할 일을 불러오는 중이에요." />}
      {mine && (attention.length || upcoming.length ? groups.map(({ key, label, rows }) => rows.length > 0 &&
        <div className="deadline-group" key={key}>
          <h3 id={`home-deadlines-${key}`}>{label}</h3>
          <ol aria-labelledby={`home-deadlines-${key}`} role="list">
            {rows.map(({ item: { task, project: owner }, deadline }) => <li key={taskKey(owner, task)}>
              <a className="deadline-row" data-deadline={deadline.kind} id={taskLinkId(owner, task)} href={taskUrl(owner, task)} onClick={onOpen}>
                <span className="deadline-content">
                  <strong className="text-preview">{task.title}</strong>
                  <small className="text-preview">{owner.name} · {task.status}</small>
                </span>
                <time dateTime={task.due} title={task.due}>{deadline.label}</time>
                <span className="deadline-arrow" aria-hidden="true" />
              </a>
            </li>)}
          </ol>
        </div>) : <Empty>마감일이 있는 미완료 업무가 없어요.</Empty>)}
    </section>
    <div className="home-context">
      <section><Heading title="내 프로젝트"><a href="#projects">전체 보기</a></Heading><ProjectRows projects={projects} limit={4} onOpen={onOpen} /></section>
      <section><Heading title="프로젝트 공지" />
        {!notices && noticesLoading && <LoadingSkeleton rows={2} label="프로젝트 공지를 불러오는 중이에요." />}
        {noticesError && <div className="status-feedback is-error" role="alert">{noticesError} <button type="button" onClick={() => void retryNotices().catch(() => {})}>다시 시도</button></div>}
        {notices?.length === 0 && <Empty>등록된 공지가 없어요.</Empty>}
        {notices?.map(({ projectId, notice }) => {
          const owner = projects.find(item => item.id === projectId)
          return owner && <a className="summary-row" key={projectId + '/' + notice.id} id={'notice-link-' + projectId + '/' + notice.id}
            href={projectUrl(owner, 'notices/' + notice.id)} onClick={onOpen}>
            <strong className="text-preview">{notice.title}</strong><small className="text-preview">{owner.name}</small>
          </a>
        })}
      </section>
    </div>
  </div>
}
