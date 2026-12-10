import { useAuth } from '../app/AuthProvider'
import type { Project } from '../data'
import { ChatView } from '../chat/ChatView'
import { NoticeView } from '../notices/NoticeView'
import { previewAttention, prioritizeDeadlines } from '../shared/deadlines'
import { projectUrl } from '../shared/navigation'
import type { RouteLinkClick } from '../shared/navigation'
import { projectMembers } from '../shared/project'
import { Empty, Heading } from '../shared/ui/Content'
import { assigneeNames, taskLinkId, taskUrl } from '../tasks/model'
import { TaskDetail } from '../tasks/TaskDetail'
import { TaskView } from '../tasks/TaskView'
import { ProjectMembers } from './ProjectMembers'
import { ProjectSettings } from './ProjectSettings'

const projectTabs = [['overview', '개요'], ['notices', '공지'], ['work', '할 일'], ['rooms', '채팅'], ['members', '팀원']] as const

function ProjectOverview({ project, onOpen }: { project: Project; onOpen: RouteLinkClick }) {
  const { attention, upcoming } = prioritizeDeadlines(project.tasks, task => task)
  const groups = [
    { key: 'attention', label: '기한이 지났거나 오늘 마감', rows: previewAttention(attention, 3) },
    { key: 'upcoming', label: '다가오는 마감', rows: upcoming.slice(0, attention.length ? 2 : 3) },
  ]

  return <div className="overview project-overview">
    <section className="project-section project-deadlines">
      <Heading title="업무 마감"><a href={projectUrl(project, 'work')}>할 일 전체</a></Heading>
      {attention.length || upcoming.length ? groups.map(({ key, label, rows }) => rows.length > 0 &&
        <div className="deadline-group" key={key}>
          <h3 id={`project-deadlines-${key}`}>{label}</h3>
          <ol aria-labelledby={`project-deadlines-${key}`} role="list">
            {rows.map(({ item: task, deadline }) => <li key={task.id}>
              <a className="deadline-row" data-deadline={deadline.kind} id={taskLinkId(project, task)} href={taskUrl(project, task)} onClick={onOpen}>
                <span className="deadline-content">
                  <strong className="text-preview">{task.title}</strong>
                  <small className="text-preview">{assigneeNames(project, task)} · {task.status}</small>
                </span>
                <time dateTime={task.due} title={task.due}>{deadline.label}</time>
                <span className="deadline-arrow" aria-hidden="true" />
              </a>
            </li>)}
          </ol>
        </div>) : <Empty>마감일이 있는 미완료 업무가 없어요.</Empty>}
    </section>
    <section className="project-section"><Heading title="공지"><a href={projectUrl(project, 'notices')}>전체 보기</a></Heading>
      {project.notices.length ? [...project.notices].sort((a, b) => Number(b.pinned) - Number(a.pinned)).slice(0, 2).map(notice => <a className="summary-row" key={notice.id} id={'notice-link-' + project.id + '/' + notice.id} href={projectUrl(project, 'notices/' + notice.id)} onClick={onOpen}><strong className="text-preview">{notice.title}</strong><small className="text-preview">{notice.detail}</small></a>) : <Empty>등록된 공지가 없어요.</Empty>}
    </section>
    <section className="project-section"><Heading title="팀원"><a href={projectUrl(project, 'members')}>팀원 보기</a></Heading><p className="member-preview">{projectMembers(project).map(member => member.username).join(' · ')}</p></section>
  </div>
}

export function ProjectPage({ project, tab, detail, photo, onOpen, returnTo, reload }: {
  project: Project; tab: string; detail?: string; returnTo?: string; photo: string; reload: () => Promise<void>; onOpen: RouteLinkClick
}) {
  const { member } = useAuth()
  const isLeader = Boolean(member && project.leader_id === member.id)

  return <>
    <div className="project-nav">
      <nav className="tabs project-tabs" aria-label="프로젝트 메뉴">
        {projectTabs.map(([key, label]) => <a key={key} href={projectUrl(project, key)} aria-current={tab === key ? 'page' : undefined}>{label}</a>)}
      </nav>
      {isLeader && <a className="project-settings-link" href={projectUrl(project, 'settings')} aria-label="프로젝트 설정" aria-current={tab === 'settings' ? 'page' : undefined}>설정</a>}
    </div>
    <div key={project.id + '/' + tab}>
      {tab === 'overview' && <ProjectOverview project={project} onOpen={onOpen} />}
      {tab === 'work' && (detail
        ? <TaskDetail key={detail} project={project} taskId={detail} reload={reload} returnTo={returnTo} />
        : <TaskView entries={project.tasks.map(task => ({ task, project }))} project={project} reload={reload} onTaskLink={onOpen} />)}
      {tab === 'settings' && !isLeader && <Empty>프로젝트 설정은 팀장만 열 수 있어요. <a href={projectUrl(project, 'members')}>팀원 보기</a></Empty>}
      {tab !== 'settings' && !projectTabs.some(([key]) => key === tab) && <Empty>프로젝트 메뉴를 찾을 수 없어요. <a href={projectUrl(project)}>프로젝트 개요</a></Empty>}
      {tab === 'notices' && <NoticeView key={detail ?? "notice-list"} onOpen={onOpen} project={project} selected={detail} returnTo={returnTo} reload={reload} />}
      {tab === 'rooms' && <ChatView key={detail ?? "room-list"} onRoomLink={onOpen} photo={photo} project={project} roomId={detail} />}
      {tab === 'members' && <ProjectMembers project={project} photo={photo} reload={reload} />}
      {tab === 'settings' && isLeader && <ProjectSettings project={project} reload={reload} />}
    </div>
  </>
}
