import { currentMemberId } from '../data'
import type { Project } from '../data'
import { projectMembers } from '../shared/project'
import { Avatar } from '../shared/ui/Avatar'
import { Heading } from '../shared/ui/Content'

export function ProjectMembers({ project, photo }: { project: Project; photo: string }) {
  return <>
    <Heading title="팀원" />
    {projectMembers(project).map(member => <div className="member-row" key={member.id}><Avatar name={member.username} src={member.id === currentMemberId ? photo : member.profile_url} />{member.username}<small>{member.id === project.leader_id ? '팀장' : ''}{member.id === currentMemberId ? ' · 나' : ''}</small></div>)}
  </>
}
