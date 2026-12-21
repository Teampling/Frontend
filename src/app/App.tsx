import { useCallback, useEffect, useState } from 'react'
import { ApiError } from '../api/client'
import type { Account } from '../api/members'
import { listMyWork, listProjectWork } from '../api/work'
import { listProjectNotices } from '../api/notices'
import { recentNotices } from '../shared/studio'
import { workIsRelevant } from '../tasks/taskList'
import { teamDay } from '../tasks/taskDates'
import { useProjectFeed } from './useProjectFeed'
import { useResource } from './useResource'
import { listProjectMembers, newestNotices, runProjectQuery } from '../api/projects'
import { ChatDirectory } from '../chat/RoomLists'
import type { Project } from '../data'
import { ProfilePage } from '../profile/ProfilePage'
import { InvitationPage } from '../projects/InvitationPage'
import { ProjectList } from '../projects/ProjectList'
import { ProjectPage } from '../projects/ProjectPage'
import { Empty, PageHeading } from '../shared/ui/Content'
import { LoadingSkeleton } from '../shared/ui/LoadingSkeleton'
import type { TaskEntry } from '../tasks/model'
import { TaskView } from '../tasks/TaskView'
import { AppShell, navigation } from './AppShell'
import { AuthPage } from './AuthPage'
import { AuthProvider, useAuth } from './AuthProvider'
import { HomeDashboard, NewTask } from './HomeDashboard'
import { useHashRoute } from './useHashRoute'

function useDayRollover() {
  const [day, setDay] = useState(() => teamDay())
  useEffect(() => {
    const update = () => setDay(teamDay())
    const timer = window.setInterval(update, 15000)
    document.addEventListener('visibilitychange', update)
    return () => { clearInterval(timer); document.removeEventListener('visibilitychange', update) }
  }, [])
  return day
}

function LoadError({ message, retry, label }: { message: string; retry: () => Promise<void>; label: string }) {
  return message ? <div role="alert" className="status-feedback is-error">{message} <button type="button" onClick={() => void retry().catch(() => {})}>{label}</button></div> : null
}

function Workspace({ member, onWithdrawn }: { member: Account; onWithdrawn: () => void }) {
  const { route, page, id, tab, detail, subdetail, heading, rememberLink, returnTo } = useHashRoute()
  const inviteToken = location.pathname === '/project/invite/accept'
    ? new URLSearchParams(location.search).get('token') ?? '' : undefined
  const visiblePage = inviteToken !== undefined ? 'invite' : page
  const projectList = useResource('projects', runProjectQuery)
  const { refresh: refreshProjects } = projectList
  const removeProjectFromList = useCallback((projectId: string) =>
    refreshProjects(items => items.filter(item => item.id !== projectId)), [refreshProjects])
  const projects = projectList.data ?? []
  const selected = visiblePage === 'project' ? projects.find(item => item.id === id) : undefined
  const selectedId = selected?.id
  const workspaceWork = visiblePage === 'home' || visiblePage === 'tasks'
  const ids = projectList.data?.map(item => item.id).sort().join(',')
  const today = useDayRollover()
  type WorkFeed = { tasks: Awaited<ReturnType<typeof listMyWork>>; fallback: boolean }
  const loadWork = useCallback(async (publish: (partial: WorkFeed) => void, signal: AbortSignal) => {
    if (!ids) return { tasks: [], fallback: false }
    let partial = false
    try { return { tasks: await listMyWork(tasks => {
      partial = true
      publish({ tasks, fallback: false })
    }, signal), fallback: false } }
    catch (error) {
      if (signal.aborted || partial || error instanceof ApiError && [401, 403].includes(error.status)) throw error
      return { tasks: [], fallback: true }
    }
  }, [ids])
  const work = useResource(workspaceWork && ids !== undefined ? 'workspace:' + ids : null, loadWork)
  const fallback = useProjectFeed(work.data?.fallback ? ids ?? '' : '', listProjectWork)
  const loadTasks = useCallback(() => listProjectWork(selectedId!), [selectedId])
  const loadMembers = useCallback(() => listProjectMembers(selectedId!), [selectedId])
  const loadNotices = useCallback(() => listProjectNotices(selectedId!), [selectedId])
  const needsTasks = ['overview', 'work', 'resources', 'rooms', 'submission'].includes(tab)
  const tasks = useResource(needsTasks ? selectedId ?? null : null, loadTasks)
  const members = useResource(selectedId ?? null, loadMembers)
  const { refresh: refreshMembers, evict: evictMembers } = members
  const refreshAfterMemberRemoval = useCallback(async (projectId: string, memberId: string, remove: () => Promise<unknown>) => {
    // 목록에서 먼저 빼서 제외 버튼을 누르자마자 사라지게 해요.
    evictMembers(projectId, items => items.filter(item => item.id !== memberId))
    try {
      await remove()
    } catch (error) {
      // 서버에서 제외되지 않았으면 실제 목록을 다시 불러와 되돌려요.
      await refreshMembers(undefined, projectId).catch(() => {})
      throw error
    }
    await Promise.all([refreshProjects(), refreshMembers(items => items.filter(item => item.id !== memberId), projectId)])
  }, [refreshProjects, refreshMembers, evictMembers])
  const notices = useResource(['overview', 'notices'].includes(tab) ? selectedId ?? null : null, loadNotices)
  const project = selected && { ...selected, member_records: members.data, members: members.data?.map(m => m.username) ?? [],
    tasks: tasks.data ?? [], notices: notices.data ?? [] }
  const taskDetail = tab === 'work' && detail && !detail.startsWith('member-')
  const name = member.username || member.email
  const photo = member.profile_url ?? ''
  const homeNotices = useProjectFeed(visiblePage === 'home' ? ids ?? '' : '', newestNotices)
  const latest = recentNotices([...homeNotices.results].flatMap(([projectId, items]) => items.map(notice => ({projectId, notice}))))
  const owners = new Map(projects.map(item => [item.id, item]))
  const data = work.data?.fallback ? [...fallback.results].flatMap(([project_id, list]) => list
    .filter(t => workIsRelevant(t, member.id)).map(task => ({ ...task, project_id }))) : work.data?.tasks ?? []
  const memberIds = [...new Set(data.filter(t => t.assignee_ids?.some(v => v !== member.id) || t.reviewer_id)
    .map(t => t.project_id).filter(id => owners.has(id)))].sort().join(',')
  const workMembers = useProjectFeed(memberIds, listProjectMembers)
  const entries: TaskEntry[] = []
  for (const task of new Map(data.map(item => [item.id, item])).values()) {
    const owner = owners.get(task.project_id)
    if (owner) entries.push({ task, project: { ...owner, member_records: workMembers.results.get(owner.id) ?? [{ id: member.id, username: name }] } })
  }
  function missing(keys: string[]) {
    return keys.length ? keys.map(key => owners.get(key)?.name ?? '프로젝트').join(', ') + ' 정보를 불러오지 못했어요.' : ''
  }
  const reload = useCallback(async () => {
    const necessary = [projectList.refresh()]
    if (workspaceWork) necessary.push(work.refresh(), fallback.refresh())
    if (['work', 'resources', 'submission'].includes(tab)) necessary.push(tasks.refresh())
    if (tab === 'notices') necessary.push(notices.refresh())
    if (tab === 'members' || tab === 'settings') necessary.push(members.refresh())
    if (tab === 'rooms') void tasks.refresh().catch(() => {})
    await Promise.all(necessary)
  }, [workspaceWork, tab, projectList.refresh, work.refresh, fallback.refresh, tasks.refresh, notices.refresh, members.refresh])

  const taskTitle = taskDetail ? project?.tasks.find(task => task.id === detail)?.title : undefined
  const title = (taskDetail ? taskTitle ?? '할 일' : selected?.name) || ({
    home: '홈', projects: '프로젝트', tasks: '내 할 일', chat: '채팅', account: '내 정보', invite: '프로젝트 초대',
  }[visiblePage] ?? '프로젝트')
  const tabLabel = ({ overview: '개요', work: '할 일', notices: '공지', resources: '자료', submission: '완료 점검',
    requests: '팀원 요청', rooms: '채팅', members: '팀원', settings: '설정' } as Record<string, string>)[tab]
  useEffect(() => {
    document.title = selected
      ? [taskTitle, tab === 'overview' ? undefined : tabLabel, selected.name, '팀플링'].filter(Boolean).join(' · ')
      : `${title} · 팀플링`
  }, [selected, taskTitle, tab, tabLabel, title])
  const portfolio = visiblePage === 'account' && id === 'portfolio'
  const needsProjects = (visiblePage !== 'account' || portfolio) && visiblePage !== 'invite'
  const ready = projectList.data !== undefined
  const fromChat = tab === 'rooms' && returnTo === '#chat'
  return <AppShell active={fromChat ? 'chat' : selected ? 'projects' : visiblePage} route={route} name={name} photo={photo} projects={projects}
    onProjectRemoved={removeProjectFromList} onReconcileProjects={projectList.reconcile}>
    {visiblePage === 'home' || selected ? <h1 className="studio-access" ref={heading} tabIndex={-1}>{title}</h1>
      : (visiblePage !== 'projects' || !ready) && <PageHeading title={title} headingRef={heading}>{visiblePage === 'tasks' && <NewTask projects={projects} reload={reload} />}</PageHeading>}
    {needsProjects && !ready && projectList.loading && <LoadingSkeleton label="프로젝트를 불러오는 중이에요." />}
    {needsProjects && <LoadError message={projectList.error} retry={projectList.refresh} label="프로젝트 목록 다시 불러오기" />}
    {workspaceWork && <>
      <LoadError message={work.error} retry={work.refresh} label="할 일 다시 불러오기" />
      <LoadError message={fallback.failed.length && !fallback.results.size ? '할 일을 불러오지 못했어요. ' + missing(fallback.failed) : missing(fallback.failed)} retry={fallback.retry} label="팀별 할 일 다시 불러오기" />
      <LoadError message={workMembers.failed.length ? '일부 담당자 이름을 불러오지 못했어요.' : ''} retry={workMembers.retry} label="담당자 이름 다시 불러오기" />
      {fallback.loading && <p role="status">팀별 할 일을 불러오는 중이에요.</p>}
      {work.loading && !!work.data?.tasks.length && <p role="status">나머지 할 일을 불러오는 중이에요.</p>}
    </>}
    {project && <ProjectPage project={project} returnTo={returnTo} tab={tab} detail={detail} subdetail={subdetail} photo={photo} reload={reload} onOpen={rememberLink}
      tasks={tasks} members={members} notices={notices} refreshProjects={refreshProjects} removeProjectFromList={removeProjectFromList}
      refreshAfterMemberRemoval={refreshAfterMemberRemoval} />}
    {visiblePage === 'invite' && <InvitationPage token={inviteToken ?? tab} reload={reload} />}
    {ready && visiblePage === 'home' && <HomeDashboard projects={projects} mine={entries} workLoading={work.loading && !work.data || fallback.loading}
      notices={latest} noticesLoading={homeNotices.loading} noticesError={missing(homeNotices.failed)} retryNotices={homeNotices.retry}
      onOpen={rememberLink} memberId={member.id} today={today} reload={reload} />}
    {ready && visiblePage === 'projects' && <ProjectList key={route} projects={projects} reload={reload} onOpen={rememberLink} headingRef={heading} />}
    {visiblePage === 'tasks' && ready && work.loading && !work.data && <LoadingSkeleton label="내 할 일을 불러오는 중이에요." />}
    {visiblePage === 'tasks' && work.data && <TaskView key={route} entries={entries} reload={reload} onTaskLink={rememberLink} />}
    {ready && visiblePage === 'chat' && <ChatDirectory projects={projects} onOpen={rememberLink} />}
    {visiblePage === 'account' && (!portfolio || ready) && <ProfilePage key={id ?? 'profile'} settings={id === 'settings'}
      onWithdrawn={onWithdrawn} returnTo={returnTo} projects={projects}
      portfolio={portfolio} projectId={portfolio && tab !== 'overview' ? tab : undefined} focusId={detail} reload={reload} />}
    {!navigation.some(([key]) => key === visiblePage) && visiblePage !== 'project' && visiblePage !== 'invite' &&
      <Empty action={<a href="#home">홈으로 이동</a>}>페이지를 찾을 수 없어요.</Empty>}
    {ready && visiblePage === 'project' && !selected && !projectList.loading && !projectList.error &&
      <Empty action={<a href="#projects">프로젝트 목록 보기</a>}>프로젝트를 찾을 수 없어요. 삭제됐거나 참여가 끝난 프로젝트일 수 있어요.</Empty>}
  </AppShell>
}

function Session() {
  const { member, loading } = useAuth()
  const [withdrawn, setWithdrawn] = useState(false)
  useEffect(() => { if (member) setWithdrawn(false) }, [member])
  if (loading) return <main><p role="status">로그인 상태를 확인하는 중이에요.</p></main>
  if (member) return <Workspace key={member.id} member={member} onWithdrawn={() => setWithdrawn(true)} />
  return <>{withdrawn && <p className="status-feedback" role="status">회원 탈퇴가 완료됐어요. 계정이 비활성화됐어요.</p>}<AuthPage /></>
}

export function App() {
  return <AuthProvider><Session /></AuthProvider>
}