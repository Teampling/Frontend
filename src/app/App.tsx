import { useCallback, useEffect, useRef, useState } from 'react'
import { apiErrorMessage } from '../api/client'
import type { Account } from '../api/members'
import { runProjectQuery } from '../api/projects'
import { listMyWork } from '../api/work'
import { ChatDirectory } from '../chat/RoomLists'
import type { Project } from '../data'
import { ProfilePage } from '../profile/ProfilePage'
import { InvitationPage } from '../projects/InvitationPage'
import { ProjectList } from '../projects/ProjectList'
import { ProjectPage } from '../projects/ProjectPage'
import { Empty, PageHeading } from '../shared/ui/Content'
import type { TaskEntry } from '../tasks/model'
import { TaskView } from '../tasks/TaskView'
import { AppShell, navigation } from './AppShell'
import { AuthPage } from './AuthPage'
import { AuthProvider, useAuth } from './AuthProvider'
import { HomeDashboard } from './HomeDashboard'
import { useHashRoute } from './useHashRoute'

function Workspace({ member }: { member: Account }) {
  const [projects, setProjects] = useState<Project[]>([])
  const [myWork, setMyWork] = useState<Awaited<ReturnType<typeof listMyWork>>>([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [workError, setWorkError] = useState('')
  const loaded = useRef(false)
  const version = useRef(0)
  const { route, page, id, tab, detail, heading, rememberLink, returnTo } = useHashRoute()
  const inviteToken = location.pathname === '/project/invite/accept'
    ? new URLSearchParams(location.search).get('token') ?? '' : undefined
  const visiblePage = inviteToken !== undefined ? 'invite' : page
  const project = visiblePage === 'project' ? projects.find(item => item.id === id) : undefined
  const taskDetail = project && tab === 'work' && detail
  const selectedTask = taskDetail ? project.tasks.find(task => task.id === detail) : undefined
  const name = member.username || member.email
  const photo = member.profile_url ?? ''

  const reload = useCallback(async () => {
    const request = ++version.current
    if (!loaded.current) setLoading(true)
    setError('')
    setWorkError('')
    const [nextProjects, nextWork] = await Promise.allSettled([runProjectQuery(), listMyWork()])
    if (request !== version.current) return
    if (nextProjects.status === 'fulfilled') {
      loaded.current = true
      setProjects(nextProjects.value)
    } else {
      setError(apiErrorMessage(nextProjects.reason))
    }
    if (nextWork.status === 'fulfilled') {
      setMyWork(nextWork.value)
    } else {
      setMyWork([])
      setWorkError(apiErrorMessage(nextWork.reason))
    }
    setLoading(false)
    if (nextProjects.status === 'rejected') throw nextProjects.reason
    if (nextWork.status === 'rejected') throw nextWork.reason
  }, [])

  useEffect(() => {
    void reload().catch(() => {})
    return () => { version.current++ }
  }, [reload])

  const mine = new Map<string, TaskEntry>()
  for (const item of projects) {
    for (const task of item.tasks) {
      if (task.assignee_ids?.includes(member.id)) mine.set(task.id, { task, project: item })
    }
  }
  for (const task of myWork) {
    const owner = projects.find(item => item.id === task.project_id)
    if (owner && !mine.has(task.id)) mine.set(task.id, { task, project: owner })
  }
  const title = (taskDetail ? selectedTask?.title ?? '업무를 찾을 수 없어요' : project?.name) || ({
    home: '홈', projects: '프로젝트', tasks: '내 할 일', chat: '채팅', account: '내 정보', invite: '프로젝트 초대',
  }[visiblePage] ?? '프로젝트')

  const needsProjects = visiblePage !== 'account' && visiblePage !== 'invite'
  const ready = !needsProjects || loaded.current

  return <AppShell active={project ? 'projects' : visiblePage} route={route} title={title} name={name} photo={photo} project={project}>
    {visiblePage !== 'projects' && <PageHeading title={title} description={taskDetail ? undefined : project?.description} headingRef={heading} />}
    {needsProjects && loading && <p role="status">프로젝트를 불러오는 중이에요.</p>}
    {needsProjects && error && <div role="alert" className="status-feedback is-error">{error} <button type="button" onClick={() => void reload().catch(() => {})}>다시 시도</button></div>}
    {(visiblePage === 'home' || visiblePage === 'tasks') && workError && <div role="alert" className="status-feedback is-error">내 할 일 조회 실패: {workError} <button type="button" onClick={() => void reload().catch(() => {})}>다시 시도</button></div>}
    {ready && project && <ProjectPage project={project} returnTo={returnTo} tab={tab} detail={detail} photo={photo} reload={reload} onOpen={rememberLink} />}
    {visiblePage === 'invite' && <InvitationPage token={inviteToken ?? tab} reload={reload} />}
    {ready && visiblePage === 'home' && <HomeDashboard projects={projects} mine={[...mine.values()]} onOpen={rememberLink} />}
    {ready && visiblePage === 'projects' && <ProjectList key={route} projects={projects} reload={reload} onOpen={rememberLink} headingRef={heading} />}
    {ready && visiblePage === 'tasks' && <TaskView entries={[...mine.values()]} reload={reload} onTaskLink={rememberLink} />}
    {ready && visiblePage === 'chat' && <ChatDirectory projects={projects} onOpen={rememberLink} />}
    {visiblePage === 'account' && <ProfilePage />}
    {!navigation.some(([key]) => key === visiblePage) && visiblePage !== 'project' && visiblePage !== 'invite' && <Empty>페이지를 찾을 수 없어요. <a href="#home">홈으로 이동</a></Empty>}
    {ready && visiblePage === 'project' && !project && <Empty>프로젝트를 찾을 수 없어요. <a href="#projects">프로젝트 목록</a></Empty>}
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
