import { currentMemberId } from '../data'
import type { Project } from '../data'
import { ChatView } from '../chat/ChatView'
import { NoticeView } from '../notices/NoticeView'
import { projectUrl } from '../shared/navigation'
import type { RouteLinkClick } from '../shared/navigation'
import { projectMembers } from '../shared/project'
import type { UpdateProject } from '../shared/project'
import { Empty, Heading } from '../shared/ui/Content'
import { assigneeNames, taskLinkId, taskUrl } from '../tasks/model'
import { TaskDetail } from '../tasks/TaskDetail'
import { TaskView } from '../tasks/TaskView'
import { ProjectMembers } from './ProjectMembers'
import { ProjectSettings } from './ProjectSettings'

const projectTabs = [['overview', '개요'], ['notices', '공지'], ['work', '할 일'], ['rooms', '채팅'], ['members', '팀원']] as const

export function ProjectPage({ project, tab, detail, photo, update, onOpen, returnTo }: {
  project: Project; tab: string; detail?: string; returnTo?: string; photo: string; update: UpdateProject; onOpen: RouteLinkClick
}) {
  const isLeader = project.leader_id === currentMemberId
  const tabs = isLeader ? [...projectTabs, ['settings', '프로젝트 설정'] as const] : projectTabs

  return <>
    <nav className="tabs project-nav" aria-label="프로젝트 메뉴">{tabs.map(([key, label]) => <a key={key} href={projectUrl(project, key)} aria-current={tab === key ? 'page' : undefined}>{label}</a>)}</nav>
    <div key={project.id + '/' + tab}>
      {tab === 'overview' && <div className="overview project-overview">
        <section className="project-section"><Heading title="공지"><a href={projectUrl(project, 'notices')}>전체 보기</a></Heading>
          {project.notices.length ? [...project.notices].sort((a, b) => Number(b.pinned) - Number(a.pinned)).slice(0, 2).map(notice => <a className="summary-row" key={notice.id} id={'notice-link-' + project.id + '/' + notice.id} href={projectUrl(project, 'notices/' + notice.id)} onClick={onOpen}><strong className="text-preview">{notice.title}</strong><small className="text-preview">{notice.detail}</small></a>) : <Empty>등록된 공지가 없어요.</Empty>}
        </section>
        <section className="project-section"><Heading title="다가오는 업무"><a href={projectUrl(project, 'work')}>할 일 보기</a></Heading>
          {[...project.tasks].filter(task => task.due && task.status !== '완료').sort((a, b) => a.due.localeCompare(b.due)).slice(0, 3).map(task => <a className="summary-row" key={task.id} id={taskLinkId(project, task)} href={taskUrl(project, task)} onClick={onOpen}><strong className="text-preview">{task.title}</strong><small>{assigneeNames(project, task)} · {task.due}</small></a>)}
          {!project.tasks.some(task => task.due && task.status !== '완료') && <Empty>예정된 업무가 없어요.</Empty>}
        </section>
        <section className="project-section"><Heading title="팀원"><a href={projectUrl(project, 'members')}>팀원 보기</a></Heading><p className="member-preview">{projectMembers(project).map(member => member.username).join(' · ')}</p></section>
      </div>}
      {tab === 'work' && (detail
        ? <TaskDetail key={detail} project={project} taskId={detail} update={update} returnTo={returnTo} />
        : <TaskView entries={project.tasks.map(task => ({ task, project }))} project={project} update={update} onTaskLink={onOpen} />)}
      {tab === 'settings' && !isLeader && <Empty>프로젝트 설정은 팀장만 열 수 있어요. <a href={projectUrl(project, 'members')}>팀원 보기</a></Empty>}
      {tab !== 'settings' && !tabs.some(([key]) => key === tab) && <Empty>프로젝트 메뉴를 찾을 수 없어요. <a href={projectUrl(project)}>프로젝트 개요</a></Empty>}
      {tab === 'notices' && <NoticeView key={detail ?? "notice-list"} onOpen={onOpen} project={project} selected={detail} returnTo={returnTo} update={change => update(project.id, change)} />}
      {tab === 'rooms' && <ChatView key={detail ?? "room-list"} onRoomLink={onOpen} photo={photo} project={project} roomId={detail} update={change => update(project.id, change)} />}
      {tab === 'members' && <ProjectMembers project={project} photo={photo} />}
      {tab === 'settings' && isLeader && <ProjectSettings project={project} update={update} />}
    </div>
  </>
}
