import { useLayoutEffect, useRef, useState } from 'react'
import { currentMemberId, demoInvitee, localId as uid } from '../data'
import type { Project } from '../data'
import { dateRangeReversed } from '../shared/dates'
import { projectUrl } from '../shared/navigation'
import { projectMembers } from '../shared/project'
import type { UpdateProject } from '../shared/project'
import { Heading } from '../shared/ui/Content'
import { DateRangeFields, readFields } from '../shared/ui/FormFields'

export function ProjectSettings({ project, update }: { project: Project; update: UpdateProject }) {
  const [inviteFeedback, setInviteFeedback] = useState('')
  const [foundInvitee, setFoundInvitee] = useState(false)
  const [infoFeedback, setInfoFeedback] = useState('')
  const [candidateId, setCandidateId] = useState('')
  const [confirmTransfer, setConfirmTransfer] = useState(false)

  const reviewButton = useRef<HTMLButtonElement>(null)
  const cancelButton = useRef<HTMLButtonElement>(null)
  useLayoutEffect(() => {
    if (confirmTransfer) cancelButton.current?.focus()
  }, [confirmTransfer])

  if (project.leader_id !== currentMemberId) return null

  const candidates = projectMembers(project).filter(member => member.id !== currentMemberId)
  const candidate = candidates.find(member => member.id === candidateId)

  function updateAsLeader(change: (value: Project) => Project) {
    return update(project.id, value => value.leader_id === currentMemberId ? change(value) : value)
  }

  return <div className="project-settings">
    <section className="project-section">
      <Heading title="프로젝트 정보" />
      <form className="edit-form" onSubmit={event => {
        const field = readFields(event)
        if (dateRangeReversed(field('start'), field('due'))) return
        if (!field('name')) {
          setInfoFeedback('프로젝트명을 입력해 주세요.')
          return
        }
        if (!updateAsLeader(value => ({ ...value, name: field('name'), description: field('description'), detail: field('description'), start_date: field('start'), end_date: field('due'), due: field('due') }))) { setInfoFeedback('프로젝트 정보를 저장하지 못했습니다.'); return }
        setInfoFeedback('프로젝트 정보를 저장했습니다.')
      }}>
        <label>프로젝트명<input name="name" required defaultValue={project.name} /></label>
        <label>소개<textarea name="description" defaultValue={project.description} /></label>
        <DateRangeFields initialStart={project.start_date} initialDue={project.due} />
        <button className="primary">정보 저장</button>
      </form>
      <p className="status-feedback" role="status">{infoFeedback}</p>
    </section>
    <section className="project-section">
      <Heading title="팀원 초대" />
      <p className="muted">로컬 미리보기입니다. 예시 회원 이메일은 {demoInvitee.email}입니다.</p>
      <form className="composer project-invite-search" onSubmit={event => {
        const email = readFields(event)('email').toLowerCase()
        const found = email === demoInvitee.email
        setFoundInvitee(found)
        setInviteFeedback(found ? '예시 회원을 찾았습니다.' : '이 이메일과 일치하는 예시 회원이 없습니다.')
      }}><input type="email" name="email" aria-label="회원 이메일" placeholder="이메일 주소" onChange={() => { setFoundInvitee(false); setInviteFeedback('') }} required /><button className="primary">회원 찾기</button></form>
      {foundInvitee && <div className="invite-preview-row"><span>{demoInvitee.username} · {demoInvitee.email}</span><button onClick={() => {
        if (projectMembers(project).some(member => member.id === demoInvitee.id)) {
          setInviteFeedback('이미 프로젝트 팀원입니다.')
          return
        }
        if (project.invitation_records?.some(item => item.member_id === demoInvitee.id && item.status === 'pending' && Date.parse(item.expires_at) > Date.now())) {
          setInviteFeedback('응답을 기다리는 초대가 있습니다.')
          return
        }
        const record = { id: uid(), project_id: project.id, member_id: demoInvitee.id, status: 'pending' as const, expires_at: new Date(Date.now() + 7 * 86400000).toISOString() }
        if (!updateAsLeader(value => projectMembers(value).some(member => member.id === demoInvitee.id) ||
          value.invitation_records?.some(item => item.member_id === demoInvitee.id && item.status === 'pending' && Date.parse(item.expires_at) > Date.now())
          ? value : { ...value, invitation_records: [...(value.invitation_records ?? []), record] })) {
          setInviteFeedback('미리보기 초대를 추가하지 못했습니다.')
          return
        }
        setInviteFeedback('이 브라우저에 미리보기 초대를 만들었습니다.')
      }}>미리보기 초대 만들기</button></div>}
      <p role="status">{inviteFeedback}</p>
      {project.invitation_records?.map(item => <p className="invite-preview-row" key={item.id}><span>{demoInvitee.email}</span>{item.status === 'pending' && Date.parse(item.expires_at) > Date.now()
        ? <a href={'#invite/' + project.id + '/' + item.id}>로컬 수락·거절 화면</a>
        : <span>{item.status === 'accepted' ? '수락' : item.status === 'declined' ? '거절' : '만료'}</span>}</p>)}
      {project.invitations.map(email => <p className="invite-preview-row" key={email}>{email} · 이전 시안 <a href={'#invite/' + project.id + '/' + encodeURIComponent(email)}>이전 초대 미리보기</a></p>)}
    </section>
    <section className="project-section">
      <Heading title="팀장 위임" />
      <p className="muted">위임이 완료되면 새 팀장이 프로젝트 정보 수정과 팀원 초대를 관리합니다.</p>
      {candidates.length ? <form className="edit-form" onSubmit={event => {
        event.preventDefault()
        if (candidate) setConfirmTransfer(true)
      }}>
        <label>새 팀장<select value={candidateId} onChange={event => {
          setCandidateId(event.target.value)
          setConfirmTransfer(false)
        }}>
          <option value="">팀원 선택</option>
          {candidates.map(member => <option key={member.id} value={member.id}>{member.username}</option>)}
        </select></label>
        {confirmTransfer && candidate && <p className="status-feedback is-warning" role="status">{candidate.username}님에게 팀장 권한을 위임할까요? 위임 후에는 프로젝트 설정을 열 수 없습니다.</p>}
        <div className="actions">
          <button ref={reviewButton} type="submit" className="primary" disabled={!candidate} aria-expanded={confirmTransfer}>위임 검토</button>
          {confirmTransfer && candidate && <>
            <button ref={cancelButton} type="button" onClick={() => {
              setConfirmTransfer(false)
              reviewButton.current?.focus()
            }}>위임 취소</button>
            <button type="button" onClick={() => {
              if (!updateAsLeader(value => projectMembers(value).some(member => member.id === candidate.id)
                ? { ...value, leader_id: candidate.id }
                : value)) return
              location.hash = projectUrl(project, 'members')
            }}>위임 확정</button>
          </>}
        </div>
      </form> : <p className="muted">초대를 수락한 팀원이 있어야 팀장 권한을 위임할 수 있습니다.</p>}
    </section>
  </div>
}
