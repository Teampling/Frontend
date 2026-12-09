import type { Notice, Project } from '../data'
import { ProjectRows } from '../projects/ProjectList'
import { localDateKey } from '../shared/dates'
import { projectUrl } from '../shared/navigation'
import type { RouteLinkClick } from '../shared/navigation'
import { projectMembers } from '../shared/project'
import { LoadingSkeleton } from '../shared/ui/LoadingSkeleton'
import { Empty, Heading } from '../shared/ui/Content'
import { assigneeNames, taskKey, taskLinkId, taskUrl } from '../tasks/model'
import type { TaskEntry } from '../tasks/model'

export function HomeDashboard({ projects, mine, workLoading, notices, noticesLoading, noticesError, retryNotices, onOpen }: {
  projects: Project[]; mine?: TaskEntry[]; workLoading: boolean; onOpen: RouteLinkClick
  notices?: { projectId: string; notice: Notice }[]; noticesLoading: boolean; noticesError: string; retryNotices: () => Promise<void>
}) {
  const upcoming = (mine ?? []).filter(({ task }) => task.status !== '완료' && task.due).sort((a, b) => a.task.due.localeCompare(b.task.due))
  const today = new Date()
  const soon = new Date(today)
  soon.setDate(soon.getDate() + 3)
  const todayKey = localDateKey(today)
  const soonKey = localDateKey(soon)
  const homeStats = [
    { tone: 'overdue', label: '기한 지남', count: upcoming.filter(({ task }) => task.due < todayKey).length },
    { tone: 'soon', label: '마감 임박', count: upcoming.filter(({ task }) => task.due >= todayKey && task.due <= soonKey).length },
    { tone: 'progress', label: '진행 중', count: (mine ?? []).filter(({ task }) => task.status === '진행 중').length },
  ]
  return <div className="home-dashboard">
    <section className="home-priority">
      <Heading title="다음에 할 일"><a href="#tasks">내 할 일 전체</a></Heading>
      {workLoading && <LoadingSkeleton variant="list" label="내 할 일을 불러오는 중이에요." />}
      {mine && <><dl className="home-stats">{homeStats.map(stat => <div key={stat.tone} data-tone={stat.tone}><dt>{stat.label}</dt><dd>{stat.count}건</dd></div>)}</dl>
      {upcoming.length ? <div className="priority-list">
        {upcoming.slice(0, 5).map(({ task, project: owner }) => {
          const urgency = task.due < todayKey ? 'overdue' : task.due <= soonKey ? 'soon' : 'upcoming'
          const label = urgency === 'overdue' ? '기한 지남' : task.due === todayKey ? '오늘 마감' : urgency === 'soon' ? '마감 임박' : '예정'
          const assigneeCount = task.assignee_ids?.length ?? 0
          const firstAssignee = assigneeCount > 0
            ? projectMembers(owner).find(member => member.id === task.assignee_ids?.[0])?.username ?? '알 수 없는 팀원'
            : assigneeNames(owner, task)
          return <a className="priority-row task-link" data-urgency={urgency} key={taskKey(owner, task)} id={taskLinkId(owner, task)} href={taskUrl(owner, task)} onClick={onOpen}>
            <strong className="text-preview">{task.title}</strong>
            <span className="priority-meta">
              <span className="priority-timing">
                <span className="priority-deadline"><time dateTime={task.due}>{task.due}</time></span>
                <span className="priority-status">{task.status}</span>
              </span>
              <span className="priority-context">
                <span className="priority-project">{owner.name}</span>
                <span className="priority-assignees">
                  <span className="priority-assignee-name">{firstAssignee}</span>
                  {assigneeCount > 1 && <span className="priority-assignee-count">외 {assigneeCount - 1}명</span>}
                </span>
              </span>
            </span>
            <span className="urgency-label">{label}</span>
          </a>
        })}
      </div> : <Empty>마감일이 있는 미완료 업무가 없어요. <a href="#tasks">내 할 일 보기</a></Empty>}</>}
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
