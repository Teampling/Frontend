import { leaveProject, removeMember } from '../api/projects'
import { useApiAction } from '../api/useApiAction'
import { useAuth } from '../app/AuthProvider'
import type { Project } from '../data'
import { projectMembers } from '../shared/project'
import { Avatar } from '../shared/ui/Avatar'
import { Empty, Heading } from '../shared/ui/Content'

export function ProjectMembers({ project, photo, reload }: { project: Project; photo: string; reload: () => Promise<void> }) {
  const { member } = useAuth()
  const action = useApiAction()
  const members = projectMembers(project)
  const isLeader = project.leader_id === member?.id

  return <>
    <Heading title="팀원" />
    {!members.length && <Empty>표시할 팀원이 없어요.</Empty>}
    {members.map(item => <div className="member-row" key={item.id}>
      <Avatar name={item.username} src={item.id === member?.id ? photo : item.profile_url} />
      {item.username}<small>{item.id === project.leader_id ? '팀장' : ''}{item.id === member?.id ? ' · 나' : ''}</small>
      {isLeader && item.id !== member?.id && <button type="button" disabled={action.pending} onClick={() => {
        if (!window.confirm(item.username + '님을 프로젝트에서 제외할까요?')) return
        void action.run(async () => {
          await removeMember(project.id, item.id)
          await reload()
        })
      }}>팀원 제외</button>}
    </div>)}
    {!isLeader && member && <button type="button" disabled={action.pending} onClick={() => {
      if (!window.confirm('이 프로젝트에서 나갈까요?')) return
      void action.run(async () => {
        await leaveProject(project.id)
        location.hash = '#projects'
        await reload()
      })
    }}>프로젝트 나가기</button>}
    <p className="status-feedback is-error" role="status">{action.error}</p>
  </>
}
