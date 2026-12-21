import { useEffect } from 'react'
import { ProjectCover } from './ProjectCover'
import { ProjectFiles } from './ProjectFiles'
import { SubmissionPage } from '../submission/SubmissionPage'
import { Redirect, RequestDestination } from '../coordination/RequestDestination'
import { legacyDestination } from '../coordination/routes'
import { SmartText } from '../shared/ui/SmartText'
import { teamDay } from '../tasks/taskDates'
import { useAuth } from '../app/AuthProvider'
import type { Project } from '../data'
import { ChatView } from '../chat/ChatView'
import { NoticeReceipt } from '../notices/NoticeReceipt'
import { NoticeView } from '../notices/NoticeView'
import { previewAttention, prioritizeDeadlines } from '../shared/deadlines'
import { projectUrl } from '../shared/navigation'
import type { RouteLinkClick } from '../shared/navigation'
import { projectMembers } from '../shared/project'
import { Empty, Heading } from '../shared/ui/Content'
import { assigneeNames, taskLinkId, taskStatusLabel, taskUrl } from '../tasks/model'
import { TaskDetail } from '../tasks/TaskDetail'
import { TaskView } from '../tasks/TaskView'
import { ProjectMembers } from './ProjectMembers'
import { ProjectSettings } from './ProjectSettings'

const projectTabs = [
  ['overview', '개요', '프로젝트 요약과 가까운 마감'],
  ['work', '할 일', '팀 할 일 목록과 담당자'],
  ['notices', '공지', '팀 공지'],
  ['resources', '자료', '할 일에 첨부된 파일'],
  ['submission', '완료 점검', '완료 전에 파일과 조건 확인'],
  ['rooms', '채팅', '단체 채팅과 1:1 대화'],
  ['members', '팀원', '팀원과 초대 관리'],
] as const

function ProjectOverview({ project, onOpen, tasksReady, noticesReady }: { project: Project; onOpen: RouteLinkClick; tasksReady: boolean; noticesReady: boolean }) {
  const { attention, upcoming } = prioritizeDeadlines(project.tasks, task => task, new Date(teamDay() + 'T12:00:00'))
  const groups = [
    { key: 'attention', label: '기한이 지났거나 오늘 마감', rows: previewAttention(attention, 3) },
    { key: 'upcoming', label: '다가오는 마감', rows: upcoming.slice(0, attention.length ? 2 : 3) },
  ]

  return <div className="overview project-overview">
    <section className="project-section project-deadlines">
      <Heading title="할 일 마감"><a href={projectUrl(project, 'work')}>팀 할 일 보기</a></Heading>
      {attention.length || upcoming.length ? groups.map(({ key, label, rows }) => rows.length > 0 &&
        <div className="deadline-group" key={key}>
          <h3 id={`project-deadlines-${key}`}>{label}</h3>
          <ol aria-labelledby={`project-deadlines-${key}`} role="list">
            {rows.map(({ item: task, deadline }) => <li key={task.id}>
              <a className="deadline-row" data-deadline={deadline.kind} id={taskLinkId(project, task)} href={taskUrl(project, task)} onClick={onOpen}>
                <span className="deadline-content">
                  <strong className="text-preview">{task.title}</strong>
                  <small className="text-preview">{assigneeNames(project, task)} · {taskStatusLabel(task)}</small>
                </span>
                <time dateTime={task.due}>{deadline.fullLabel}</time>
                <span className="deadline-arrow" aria-hidden="true" />
              </a>
            </li>)}
          </ol>
        </div>) : tasksReady
          ? <Empty action={<a href={projectUrl(project, 'work')}>할 일 추가하기</a>}>마감일이 있는 미완료 할 일이 없어요.</Empty>
          : <p role="status">할 일 마감을 확인하는 중이에요.</p>}
    </section>
    <section className="project-section"><Heading title="공지"><a href={projectUrl(project, 'notices')}>전체 보기</a></Heading>
      {project.notices.length ? [...project.notices].sort((a, b) => Number(b.pinned) - Number(a.pinned)).slice(0, 2).map(notice =>
        <a className="summary-row" key={notice.id} id={'notice-link-' + project.id + '/' + notice.id}
          href={projectUrl(project, 'notices/' + notice.id)} onClick={onOpen}>
          <NoticeReceipt item={notice} />
          <strong className="text-preview">{notice.title}</strong>
          <small className="text-preview">{notice.detail}</small>
        </a>)
        : noticesReady ? <Empty action={<a href={projectUrl(project, 'notices')}>공지 작성하기</a>}>등록된 공지가 없어요.</Empty>
        : <p role="status">공지를 확인하는 중이에요.</p>}
    </section>
    <section className="project-section"><Heading title="팀원"><a href={projectUrl(project, 'members')}>팀원 보기</a></Heading>
      <ul className="member-workload">{projectMembers(project).map(member => {
        const assigned = project.tasks.filter(task => task.assignee_ids?.includes(member.id))
        const doing = assigned.filter(task => task.status === '진행 중')
        const done = assigned.filter(task => task.status === '완료').length
        const next = doing[0] ?? assigned.find(task => task.status !== '완료')
        const reviews = project.tasks.filter(task => task.reviewer_id === member.id && task.review_status === 'requested').length
        return <li key={member.id}>
          <a id={'workload-' + project.id + '-' + member.id} href={projectUrl(project, 'work/member-' + member.id)} onClick={onOpen}>
            <span><strong>{member.username}</strong> · {member.id === project.leader_id ? '팀장' : '팀원'}</span>
            {tasksReady ? <>
              <small>담당 {assigned.length} · 진행 중 {doing.length} · 완료 {done}{reviews > 0 && ` · 검토 대기 ${reviews}`}</small>
              <span className="text-preview">{next ? next.title : assigned.length ? '맡은 일을 모두 마쳤어요.' : '배정된 일이 없어요.'}</span>
            </> : <small>맡은 일 확인 중…</small>}
          </a>
        </li>
      })}</ul>
    </section>
  </div>
}

type Resource = { data?: unknown; loading: boolean; error: string; refresh: () => Promise<void> }

function Issue({ source, label }: { source: Resource; label: string }) {
  if (source.error) return <p className="status-feedback is-error" role="alert">{label} · {source.error} <button onClick={() => void source.refresh().catch(() => {})}>{label} 다시 불러오기</button></p>
  return source.loading && !source.data ? <p role="status">{label} 불러오는 중…</p> : null
}

export function ProjectPage({ project, tab, detail, subdetail, photo, onOpen, returnTo, reload, tasks, members, notices, refreshProjects, removeProjectFromList, refreshAfterMemberRemoval }: {
  project: Project; tab: string; detail?: string; subdetail?: string; returnTo?: string; photo: string; reload: () => Promise<void>; onOpen: RouteLinkClick
  tasks: Resource; members: Resource; notices: Resource; refreshProjects: () => Promise<void>; removeProjectFromList: (projectId: string) => Promise<void>
  refreshAfterMemberRemoval: (projectId: string, memberId: string, remove: () => Promise<unknown>) => Promise<void>
}) {
  const { member } = useAuth()
  const isLeader = Boolean(member && project.leader_id === member.id)
  const filter = detail?.startsWith('member-') ? detail.slice(7) : undefined
  const inspect = tab === 'work' && detail && !filter
  const workRoute = projectUrl(project, 'work')
  const memberRoute = workRoute + '/member-'
  const fromWork = returnTo === workRoute || returnTo?.startsWith(memberRoute)
  const collectionFilter = inspect ? returnTo?.startsWith(memberRoute) ? returnTo.slice(memberRoute.length) : undefined : filter
  const compact = !!inspect || tab === 'requests' || (tab === 'rooms' && !!detail)
  const ready = tasks.data != null && members.data != null && member
  useEffect(() => {
    if (!inspect) return
    function exit(event: KeyboardEvent) {
      if (event.key !== 'Escape' || event.isComposing || event.defaultPrevented || document.querySelector('dialog[open], .st-editor')) return
      location.hash = returnTo ?? workRoute
    }
    window.addEventListener('keydown', exit)
    return () => window.removeEventListener('keydown', exit)
  }, [inspect, returnTo, workRoute])
  if (tab === 'coordination') return <Redirect to={legacyDestination(project.id, detail, subdetail)} />
  return <>
    <ProjectCover project={project} refresh={refreshProjects} compact={compact} />
    <nav className="project-links" aria-label="프로젝트 메뉴">
      {projectTabs.map(([key, label, description]) => <a key={key} href={projectUrl(project, key)} title={description}
        aria-label={`${label} · ${description}`} aria-current={tab === key ? 'page' : undefined}>{label}</a>)}
      {isLeader && <a href={projectUrl(project, 'settings')} title="프로젝트 정보, 팀장 위임과 삭제"
        aria-label="설정 · 프로젝트 정보, 팀장 위임과 삭제" aria-current={tab === 'settings' ? 'page' : undefined}>설정</a>}
    </nav>
    <div key={project.id + '/' + tab} className="project-space" data-tab={tab}>
      <Issue source={members} label="팀원" /><Issue source={tasks} label="할 일" /><Issue source={notices} label="공지" />
      {tab === 'overview' && <>
        {project.description && <p className="project-intro"><SmartText text={project.description} /></p>}
        <ProjectOverview project={project} onOpen={onOpen} tasksReady={tasks.data != null} noticesReady={notices.data != null} />
      </>}
      {tab === 'work' && tasks.data != null && <div className={inspect && fromWork ? 'inspect-work' : undefined}>
        {(!inspect || fromWork) && <nav aria-label="할 일 목록">
          <TaskView entries={project.tasks.map(task => ({ task, project }))} project={project}
            memberFilter={collectionFilter} reload={reload} onTaskLink={onOpen} />
        </nav>}
        {inspect && <TaskDetail key={`${detail}/${subdetail ?? ''}`} project={project} taskId={detail} focusId={subdetail} reload={reload} returnTo={returnTo} />}
      </div>}
      {tab === 'resources' && tasks.data != null && <ProjectFiles project={project} />}
      {tab === 'submission' && ready && <SubmissionPage project={project} memberId={ready.id} reload={reload} />}
      {tab === 'requests' && member && <RequestDestination projectId={project.id} memberId={member.id} reload={reload} requestId={detail} onOpen={onOpen} />}
      {tab === 'submission' && !ready && !members.error && !tasks.error &&
        <p role="status">프로젝트를 확인하고 있어요.</p>}
      {tab === 'settings' && !isLeader && <Empty action={<a href={projectUrl(project, 'members')}>팀원 보기</a>}>프로젝트 설정은 팀장만 열 수 있어요.</Empty>}
      {tab !== 'settings' && tab !== 'requests' && !projectTabs.some(([key]) => key === tab) &&
        <Empty action={<a href={projectUrl(project)}>프로젝트 개요 보기</a>}>프로젝트 메뉴를 찾을 수 없어요.</Empty>}
      {tab === 'notices' && notices.data != null && <NoticeView key={detail ?? 'notice-list'} onOpen={onOpen} project={project} selected={detail} returnTo={returnTo} reload={reload} />}
      {tab === 'rooms' && <ChatView key={detail ?? 'room-list'} onRoomLink={onOpen} photo={photo} project={project} roomId={detail} returnTo={returnTo} reload={reload} />}
      {tab === 'members' && members.data != null && <ProjectMembers project={project} photo={photo} removeProjectFromList={removeProjectFromList}
        refreshAfterMemberRemoval={refreshAfterMemberRemoval} />}
      {tab === 'settings' && isLeader && members.data != null && <ProjectSettings project={project} reload={reload} removeProjectFromList={removeProjectFromList} />}
    </div>
  </>
}