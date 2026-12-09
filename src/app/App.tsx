import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react'
import { apiErrorMessage } from '../api/client'
import type { Account } from '../api/members'
import { getProjectDetails, loadHomeNotices, loadWorkspaceMembers, loadWorkspaceWork, runProjectQuery } from '../api/projects'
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
import { HomeDashboard } from './HomeDashboard'
import { useHashRoute } from './useHashRoute'

function useResource<T>(scope: string | null, load: () => Promise<T>, merge?: (previous: T | undefined, next: T) => T) {
  const cache = useRef(new Map<string, T>())
  const version = useRef(0)
  const active = useRef({ scope, load, merge })
  const [status, setStatus] = useState<{ scope: string; loading: boolean; error: string }>()

  useLayoutEffect(() => {
    active.current = { scope, load, merge }
    version.current++
    return () => { version.current++ }
  }, [scope, load, merge])

  const refresh = useCallback(async () => {
    const request = ++version.current
    const { scope: key, load: fetchResource, merge: mergeData } = active.current
    if (key === null) return
    setStatus({ scope: key, loading: true, error: '' })
    try {
      const data = await fetchResource()
      if (request !== version.current) return
      cache.current.set(key, mergeData ? mergeData(cache.current.get(key), data) : data)
      setStatus({ scope: key, loading: false, error: '' })
    } catch (failure) {
      if (request !== version.current) return
      setStatus({ scope: key, loading: false, error: apiErrorMessage(failure) })
      throw failure
    }
  }, [])

  useEffect(() => {
    if (scope !== null) void refresh().catch(() => {})
  }, [scope, load, refresh])

  const data = scope === null ? undefined : cache.current.get(scope)
  const current = status?.scope === scope ? status : undefined
  return { data, loading: scope !== null && (current?.loading ?? data === undefined), error: current?.error ?? '', refresh }
}

function mergeWorkspaceMembers(
  previous: Awaited<ReturnType<typeof loadWorkspaceMembers>> | undefined,
  next: Awaited<ReturnType<typeof loadWorkspaceMembers>>,
) {
  return { ...next, records: new Map([...(previous?.records ?? []), ...next.records]) }
}

function LoadError({ message, retry }: { message: string; retry: () => Promise<void> }) {
  return message ? <div role="alert" className="status-feedback is-error">{message} <button type="button" onClick={() => void retry().catch(() => {})}>다시 시도</button></div> : null
}

function Workspace({ member }: { member: Account }) {
  const { route, page, id, tab, detail, heading, rememberLink, returnTo } = useHashRoute()
  const inviteToken = location.pathname === '/project/invite/accept'
    ? new URLSearchParams(location.search).get('token') ?? '' : undefined
  const visiblePage = inviteToken !== undefined ? 'invite' : page
  const projectList = useResource('projects', runProjectQuery)
  const projects = projectList.data ?? []
  const selected = visiblePage === 'project' ? projects.find(item => item.id === id) : undefined
  const selectedId = selected?.id
  const workspaceWork = visiblePage === 'home' || visiblePage === 'tasks'
  const ids = projectList.data?.map(item => item.id).sort().join(',')
  const loadWork = useCallback(() => loadWorkspaceWork(ids ? ids.split(',') : []), [ids])
  const loadDetail = useCallback(() => getProjectDetails(selectedId!), [selectedId])
  const work = useResource(workspaceWork && ids !== undefined ? 'workspace-work:' + ids : null, loadWork)
  const detailData = useResource(selectedId ?? null, loadDetail)
  const project = selected && detailData.data ? { ...selected, ...detailData.data } : undefined
  const taskDetail = selected && tab === 'work' && detail
  const selectedTask = taskDetail ? project?.tasks.find(task => task.id === detail) : undefined
  const name = member.username || member.email
  const photo = member.profile_url ?? ''

  const homeIds = projectList.data?.map(item => item.id).join(',')
  const loadNotices = useCallback(() => loadHomeNotices(homeIds ? homeIds.split(',') : []), [homeIds])
  const homeNotices = useResource(visiblePage === 'home' && homeIds !== undefined ? 'home-notices:' + homeIds : null, loadNotices)

  const mine = new Map<string, TaskEntry>()
  const workData = work.data
  const owners = new Map(projects.map(item => [item.id, item]))
  if (workData) {
    for (const item of projects) {
      for (const task of workData.assignedSources.get(item.id) ?? []) {
        if (task.assignee_ids?.includes(member.id)) mine.set(task.id, { task, project: item })
      }
    }
    for (const task of workData.authored) {
      const owner = owners.get(task.project_id)
      if (owner && !mine.has(task.id)) mine.set(task.id, { task, project: owner })
    }
  }

  const memberIds = [...new Set([...mine.values()]
    .filter(({ task }) => task.assignee_ids?.some(id => id !== member.id))
    .map(({ project: owner }) => owner.id))].sort().join(',')
  const loadMembers = useCallback(() => loadWorkspaceMembers(memberIds ? memberIds.split(',') : []), [memberIds, workData])
  const workMembers = useResource(memberIds ? 'workspace-members:' + memberIds : null, loadMembers, mergeWorkspaceMembers)
  const entries = [...mine.values()].map(({ task, project: owner }) => ({
    task,
    project: {
      ...owner,
      member_records: workMembers.data?.records.get(owner.id) ?? [{ id: member.id, username: name }],
    },
  }))

  const reload = useCallback(async () => {
    const outcomes = await Promise.allSettled([projectList.refresh(), work.refresh(), detailData.refresh(), homeNotices.refresh()])
    const failed = outcomes.find(outcome => outcome.status === 'rejected')
    if (failed?.status === 'rejected') throw failed.reason
  }, [projectList.refresh, work.refresh, detailData.refresh, homeNotices.refresh])

  const title = (taskDetail ? selectedTask?.title ?? (project ? '업무를 찾을 수 없어요' : '업무') : selected?.name) || ({
    home: '홈', projects: '프로젝트', tasks: '내 할 일', chat: '채팅', account: '내 정보', invite: '프로젝트 초대',
  }[visiblePage] ?? '프로젝트')
  const needsProjects = visiblePage !== 'account' && visiblePage !== 'invite'
  const ready = projectList.data !== undefined
  const loadingSelected = visiblePage === 'project' && !project &&
    (selected ? detailData.loading : projectList.loading)
  const workLoading = workspaceWork && ready && work.loading && !workData

  return <AppShell active={selected ? 'projects' : visiblePage} route={route} title={title} name={name} photo={photo} project={selected}>
    {(visiblePage !== 'projects' || !ready) && <PageHeading title={title} description={taskDetail ? undefined : selected?.description} headingRef={heading} />}
    {needsProjects && !ready && projectList.loading &&
      <LoadingSkeleton variant={visiblePage === 'home' ? 'dashboard' : 'list'} label="프로젝트를 불러오는 중이에요." />}
    {needsProjects && <LoadError message={projectList.error} retry={projectList.refresh} />}
    {workspaceWork && <LoadError message={work.error && '내 할 일 조회 실패: ' + work.error} retry={work.refresh} />}
    {workspaceWork && workMembers.data?.failed && <LoadError message="일부 담당자 이름을 불러오지 못했어요." retry={workMembers.refresh} />}
    {ready && loadingSelected && <LoadingSkeleton label="프로젝트 상세를 불러오는 중이에요." />}
    {selected && <LoadError message={detailData.error} retry={detailData.refresh} />}
    {project && <ProjectPage project={project} returnTo={returnTo} tab={tab} detail={detail} photo={photo} reload={reload} onOpen={rememberLink} />}
    {visiblePage === 'invite' && <InvitationPage token={inviteToken ?? tab} reload={reload} />}
    {ready && visiblePage === 'home' && <HomeDashboard projects={projects} mine={workData ? entries : undefined} workLoading={workLoading} notices={homeNotices.data} noticesLoading={homeNotices.loading} noticesError={homeNotices.error} retryNotices={homeNotices.refresh} onOpen={rememberLink} />}
    {ready && visiblePage === 'projects' && <ProjectList key={route} projects={projects} reload={reload} onOpen={rememberLink} headingRef={heading} />}
    {visiblePage === 'tasks' && workLoading && <LoadingSkeleton label="내 할 일을 불러오는 중이에요." />}
    {visiblePage === 'tasks' && workData && <TaskView entries={entries} reload={reload} onTaskLink={rememberLink} />}
    {ready && visiblePage === 'chat' && <ChatDirectory projects={projects} onOpen={rememberLink} />}
    {visiblePage === 'account' && <ProfilePage />}
    {!navigation.some(([key]) => key === visiblePage) && visiblePage !== 'project' && visiblePage !== 'invite' && <Empty>페이지를 찾을 수 없어요. <a href="#home">홈으로 이동</a></Empty>}
    {ready && visiblePage === 'project' && !selected && !projectList.loading && !projectList.error &&
      <Empty>프로젝트를 찾을 수 없어요. <a href="#projects">프로젝트 목록</a></Empty>}
  </AppShell>
}

function Session() {
  const { member, loading } = useAuth()
  if (loading) return <main><p role="status">로그인 상태를 확인하는 중이에요.</p></main>
  return member ? <Workspace key={member.id} member={member} /> : <AuthPage />
}

export function App() {
  return <AuthProvider><Session /></AuthProvider>
}
