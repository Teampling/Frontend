import { useLayoutEffect, useRef, useState } from 'react'
import { ChatDirectory } from '../chat/RoomLists'
import { currentMemberId, initialProjects, normalizeProjects, withScaleDemo } from '../data'
import type { Project } from '../data'
import { withLongContentDemo } from '../longContentDemo'
import { ProfilePage } from '../profile/ProfilePage'
import { InvitationPage } from '../projects/InvitationPage'
import { ProjectList } from '../projects/ProjectList'
import { ProjectPage } from '../projects/ProjectPage'
import { projectMembers } from '../shared/project'
import { readStored, useStored } from '../shared/storage'
import { Empty, PageHeading } from '../shared/ui/Content'
import { TaskView } from '../tasks/TaskView'
import { AppShell, navigation } from './AppShell'
import { HomeDashboard } from './HomeDashboard'
import { useHashRoute } from './useHashRoute'

export function App() {
  const [name, setName] = useStored('profile', '이지민')
  const [projects, setProjects] = useState(() => readStored('projects', initialProjects, (value, fromSeed) => withLongContentDemo(withScaleDemo(normalizeProjects(value, fromSeed ? '이지민' : name, fromSeed)), name).map(project => ({
    ...project, member_records: project.member_records?.map(member => member.id === currentMemberId ? { ...member, username: name } : member),
  }))))
  const latestProjects = useRef(projects)
  const [projectFeedback, setProjectFeedback] = useState<{ projectId: string; message: string }>()
  const [storageError, setStorageError] = useState('')

  function saveProjects(next: Project[], failureMessage = '브라우저 저장 공간을 사용할 수 없어 변경하지 못했습니다. 입력을 유지했으니 다시 시도해 주세요.') {
    try {
      localStorage.setItem('teampling-projects', JSON.stringify(next))
    } catch {
      setStorageError(failureMessage)
      return false
    }
    latestProjects.current = next
    setProjects(next)
    setStorageError('')
    return true
  }

  const initializedProjects = useRef(false)
  useLayoutEffect(() => {
    if (initializedProjects.current) return
    initializedProjects.current = true
    saveProjects(latestProjects.current, '초기 프로젝트 데이터를 이 브라우저에 저장하지 못했습니다.')
  }, [])

  const [photo, setPhoto] = useStored('profile-photo', '')
  const { route, page, id, tab, detail, heading, rememberLink, returnTo } = useHashRoute()
  const project = page === 'project' ? projects.find(item => item.id === id) : undefined
  const taskDetail = project && tab === 'work' && detail
  const selectedTask = taskDetail ? project.tasks.find(task => task.id === detail) : undefined
  const mine = projects.flatMap(owner => owner.tasks.filter(task => task.assignee_ids?.includes(currentMemberId)).map(task => ({ task, project: owner })))

  function update(projectId: string, change: (value: Project) => Project) {
    const current = latestProjects.current
    const project = current.find(item => item.id === projectId)
    if (!project) return false
    const next = change(project)
    if (next === project || !saveProjects(current.map(item => item === project ? next : item))) return false
    if (next.leader_id !== project.leader_id) {
      const leader = projectMembers(next).find(member => member.id === next.leader_id)
      setProjectFeedback(leader ? { projectId, message: `${leader.username}님에게 이 브라우저의 팀장 권한을 위임했습니다.` } : undefined)
    }
    return true
  }

  function renameProfile(nextName: string) {
    if (!saveProjects(latestProjects.current.map(item => ({
      ...item,
      member_records: projectMembers(item).map(member => member.id === currentMemberId ? { ...member, username: nextName } : member),
    })))) return false
    setName(nextName)
    return true
  }

  const title = (taskDetail ? selectedTask?.title ?? '업무를 찾을 수 없어요' : project?.name) || ({ home: '홈', projects: '프로젝트', tasks: '내 할 일', chat: '채팅', account: '내 정보', invite: '프로젝트 초대' }[page] ?? '프로젝트')
  return <AppShell active={project ? 'projects' : page} projects={projects} project={project} route={route} title={title} name={name} photo={photo}>
    <p className="status-feedback is-error" role="status">{storageError}</p>
    {tab === 'members' && projectFeedback?.projectId === id && <p className="status-feedback" role="status">{projectFeedback.message}</p>}
    {page !== 'projects' && <PageHeading title={title} description={taskDetail ? undefined : project?.description} headingRef={heading} />}
    {project && <ProjectPage returnTo={returnTo} project={project} tab={tab} detail={detail} photo={photo} update={update} onOpen={rememberLink} />}
    {page === 'invite' && <InvitationPage project={projects.find(item => item.id === id)} token={tab} update={update} />}
    {page === 'home' && <HomeDashboard projects={projects} mine={mine} update={update} onOpen={rememberLink} />}
    {page === 'projects' && <ProjectList key={route} projects={projects} name={name} update={update}
      addProject={item => saveProjects([...latestProjects.current, item])} onOpen={rememberLink} headingRef={heading} />}
    {page === 'tasks' && <TaskView entries={mine} update={update} onTaskLink={rememberLink} />}
    {page === 'chat' && <ChatDirectory projects={projects} onOpen={rememberLink} />}
    {page === 'account' && <ProfilePage name={name} photo={photo} setName={renameProfile} setPhoto={setPhoto} />}
    {!navigation.some(([key]) => key === page) && page !== 'project' && page !== 'invite' && <Empty>페이지를 찾을 수 없어요. <a href="#home">홈으로 이동</a></Empty>}
    {page === 'project' && !project && <Empty>프로젝트를 찾을 수 없어요. <a href="#projects">프로젝트 목록</a></Empty>}
  </AppShell>
}
