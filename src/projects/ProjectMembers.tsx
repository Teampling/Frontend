import { exitProject } from './exitProject'
import { openDirectRoom } from '../api/messaging'
import { leaveProject, removeMember } from '../api/projects'
import { useApiAction } from '../api/useApiAction'
import { useAuth } from '../app/AuthProvider'
import type { Project } from '../data'
import { projectUrl } from '../shared/navigation'
import { projectMembers } from '../shared/project'
import { Avatar } from '../shared/ui/Avatar'
import { Empty, Heading } from '../shared/ui/Content'
import { Icon } from '../shared/ui/Icon'
import { TeamInvites } from './TeamInvites'

export function ProjectMembers({ project, photo, refreshAfterMemberRemoval, removeProjectFromList }: {
  project: Project; photo: string; refreshAfterMemberRemoval: (projectId: string, memberId: string) => Promise<void>
  removeProjectFromList: (projectId: string) => Promise<void>
}) {
  const { member } = useAuth()
  const action = useApiAction()
  const members = projectMembers(project)
  const isLeader = !!member && project.leader_id === member.id
  const canLeave = !isLeader && members.some(item => item.id === member?.id)
  const inviteUrl = projectUrl(project, 'members/invite')
  const open = location.hash === inviteUrl

  return <section className="studio-team">
    <Heading title={'팀원 ' + members.length}>
      {isLeader && !open && <a className="team-cta" href={inviteUrl}><Icon name="addperson" />팀원 초대</a>}
    </Heading>
    {isLeader && <TeamInvites key={project.id} project={project} open={open} />}
    {!isLeader && <p className="muted">팀원 초대는 팀장{members.find(item => item.id === project.leader_id) ? ` ${members.find(item => item.id === project.leader_id)!.username}님` : ''}만 보낼 수 있어요.</p>}
    {!members.length && <Empty>표시할 팀원이 없어요.</Empty>}
    {action.error && <p className="status-feedback is-error" role="alert">{action.error}</p>}
    <ul>{members.map(item => <li className="team-line team-person" key={item.id}>
      <Avatar name={item.username} src={item.id === member?.id ? photo : item.profile_url} />
      <div className="team-identity"><strong>{item.username}</strong>
        <small>{item.id === project.leader_id ? '팀장' : '팀원'}{item.id === member?.id && ' · 나'}</small>
      </div>
      <div className="team-tools">
        <a href={projectUrl(project, 'work/member-' + item.id)}><Icon name="task" size={16} />담당 할 일</a>
        {item.id !== member?.id && <button aria-label={item.username + '님과 대화'} disabled={action.pending} onClick={() => {
          const from = location.hash
          void action.run(async () => {
            const room = await openDirectRoom(project.id, item.id)
            if (location.hash === from) location.hash = projectUrl(project, 'rooms/' + room.id)
          })
        }}><Icon name="chat" size={16} />대화</button>}
        {isLeader && member.id !== item.id && <details className="team-more" onBlur={event => {
          if (!event.currentTarget.contains(event.relatedTarget)) event.currentTarget.open = false
        }} onKeyDown={event => {
          if (event.key === 'Escape') {
            event.currentTarget.open = false
            event.currentTarget.querySelector('summary')?.focus()
          }
        }}>
          <summary aria-label={item.username + '님 더보기'}><Icon name="more" /></summary>
          <button type="button" disabled={action.pending} onClick={() => {
            if (!window.confirm(item.username + '님을 프로젝트에서 제외할까요? 다시 참여하려면 새 초대가 필요해요.')) return
            void action.run(async () => {
              await removeMember(project.id, item.id)
              await refreshAfterMemberRemoval(project.id, item.id)
            })
          }}>팀원 제외</button>
        </details>}
      </div>
    </li>)}</ul>
    {isLeader && members.length === 1 && <p>팀장만 남아 있어요. 프로젝트를 삭제하려면 <a href={projectUrl(project, 'settings')}>설정에서 삭제 전 확인</a>을 선택해 주세요.</p>}
    {canLeave && <button type="button" disabled={action.pending} onClick={() => {
      if (!window.confirm('나만 이 프로젝트에서 나가요. 팀과 자료는 그대로 남고, 다시 참여하려면 초대가 필요해요. 나갈까요?')) return
      void action.run(() => exitProject(project.id, leaveProject, removeProjectFromList))
    }}>프로젝트 나가기</button>}
  </section>
}
