import { demoInvitee, localId as uid } from '../data'
import type { Project } from '../data'
import { projectUrl } from '../shared/navigation'
import { projectMembers } from '../shared/project'
import type { UpdateProject } from '../shared/project'
import { Empty, Heading } from '../shared/ui/Content'

export function InvitationPage({ project: inviteProject, token, update }: {
  project?: Project; token: string; update: UpdateProject
}) {
  const invitation = inviteProject?.invitation_records?.find(item => item.id === token)
  const legacyInviteEmail = inviteProject?.invitations.find(email => encodeURIComponent(email) === token)

  return (inviteProject && invitation?.status === 'pending' && Date.parse(invitation.expires_at) > Date.now() ? <section className="form-panel invite-preview">
  <p className="muted">예시 회원의 응답을 이 브라우저에서 시뮬레이션합니다.</p>
  <Heading title={inviteProject.name} />
  <p>{inviteProject.description}</p>
  <p className="muted">{demoInvitee.username} · {demoInvitee.email}</p>
  <div className="actions">
    {(['accepted', 'declined'] as const).map(status => <button key={status} onClick={() => {
      if (!update(inviteProject.id, value => ({
        ...value,
        invitation_records: value.invitation_records?.map(item => item.id === invitation.id ? { ...item, status } : item),
        member_records: status === 'accepted' && !projectMembers(value).some(member => member.id === demoInvitee.id) ? [...projectMembers(value), demoInvitee] : value.member_records,
      }))) return
      location.hash = projectUrl(inviteProject, 'members')
    }}>{status === 'accepted' ? '수락 시뮬레이션' : '거절 시뮬레이션'}</button>)}
    <a href={projectUrl(inviteProject, 'members')}>팀원 화면으로 돌아가기</a>
  </div>
</section> : inviteProject && legacyInviteEmail ? <section className="form-panel invite-preview">
  <Heading title={inviteProject.name} />
  <p>이전 시안의 이메일 초대입니다. 서버 회원 조회나 메일 전송 없이 이 브라우저에서만 처리합니다.</p>
  <p>{legacyInviteEmail}</p>
  <div className="actions">
    <button onClick={() => {
      if (!update(inviteProject.id, value => ({
        ...value,
        invitations: value.invitations.filter(email => email !== legacyInviteEmail),
        member_records: projectMembers(value).some(member => member.email === legacyInviteEmail || member.username === legacyInviteEmail)
          ? value.member_records : [...projectMembers(value), { id: uid(), username: legacyInviteEmail, email: legacyInviteEmail }],
      }))) return
      location.hash = projectUrl(inviteProject, 'members')
    }}>이전 시안 수락</button>
    <a href={projectUrl(inviteProject, 'members')}>팀원 화면으로 돌아가기</a>
  </div>
</section> : <Empty>이 브라우저에서 응답 가능한 초대를 찾을 수 없어요. <a href={inviteProject ? projectUrl(inviteProject, 'members') : '#projects'}>돌아가기</a></Empty>)
}
