import { useLayoutEffect, useRef, useState } from 'react'
import { findMemberByEmail } from '../api/members'
import type { Account } from '../api/members'
import { deleteProject, editProject, inviteMember, transferLeadership } from '../api/projects'
import { useApiAction } from '../api/useApiAction'
import { useAuth } from '../app/AuthProvider'
import type { Project } from '../data'
import { dateRangeReversed } from '../shared/dates'
import { projectUrl } from '../shared/navigation'
import { projectMembers } from '../shared/project'
import { Heading } from '../shared/ui/Content'
import { DateRangeFields, readFields } from '../shared/ui/FormFields'

export function ProjectSettings({ project, reload }: { project: Project; reload: () => Promise<void> }) {
  const { member } = useAuth()
  const info = useApiAction()
  const invitation = useApiAction()
  const transfer = useApiAction()
  const deletion = useApiAction()
  const [invitee, setInvitee] = useState<Account | null>(null)
  const [inviteFeedback, setInviteFeedback] = useState('')
  const [infoFeedback, setInfoFeedback] = useState('')
  const [candidateId, setCandidateId] = useState('')
  const [confirmTransfer, setConfirmTransfer] = useState(false)
  const reviewButton = useRef<HTMLButtonElement>(null)
  const cancelButton = useRef<HTMLButtonElement>(null)
  useLayoutEffect(() => {
    if (confirmTransfer) cancelButton.current?.focus()
  }, [confirmTransfer])

  if (!member || project.leader_id !== member.id) return null

  const candidates = projectMembers(project).filter(item => item.id !== member.id)
  const candidate = candidates.find(item => item.id === candidateId)
  const alreadyMember = projectMembers(project).some(item => item.id === invitee?.id)

  return <div className="project-settings">
    <section className="project-section">
      <Heading title="프로젝트 정보" />
      <form className="edit-form" onSubmit={event => {
        const field = readFields(event)
        const name = field('name')
        const detail = field('description')
        const start_date = field('start') || undefined
        const end_date = field('due') || undefined
        if (!name || dateRangeReversed(start_date ?? '', end_date ?? '')) return
        setInfoFeedback('')
        void info.run(async () => {
          await editProject(project.id, { name, detail, start_date, end_date })
          setInfoFeedback('프로젝트 정보를 저장했습니다.')
          await reload()
        })
      }}>
        <label>프로젝트명<input name="name" required pattern=".*\S.*" defaultValue={project.name} /></label>
        <label>소개<textarea name="description" defaultValue={project.description} /></label>
        <DateRangeFields initialStart={project.start_date} initialDue={project.due} />
        <button className="primary" disabled={info.pending}>정보 저장</button>
      </form>
      <p className="status-feedback" role="status">{infoFeedback}</p>
      <p className="status-feedback is-error" role="status">{info.error}</p>
    </section>
    <section className="project-section">
      <Heading title="팀원 초대" />
      <form className="composer project-invite-search" onSubmit={event => {
        const email = readFields(event)('email')
        setInvitee(null)
        setInviteFeedback('')
        void invitation.run(async () => setInvitee(await findMemberByEmail(email)))
      }}><input type="email" name="email" aria-label="회원 이메일" placeholder="이메일 주소" disabled={invitation.pending} onChange={() => {
        setInvitee(null)
        setInviteFeedback('')
      }} required /><button className="primary" disabled={invitation.pending}>회원 찾기</button></form>
      {invitee && <div className="invite-preview-row"><span>{invitee.username || invitee.email}{invitee.username && ' · ' + invitee.email}</span>
        {alreadyMember ? <span>이미 프로젝트 팀원입니다.</span> : <button type="button" disabled={invitation.pending} onClick={() => {
          void invitation.run(async () => {
            await inviteMember(project.id, invitee.id)
            setInvitee(null)
            setInviteFeedback('초대 이메일을 보냈습니다.')
          })
        }}>초대 보내기</button>}
      </div>}
      <p className="status-feedback" role="status">{inviteFeedback}</p>
      <p className="status-feedback is-error" role="status">{invitation.error}</p>
    </section>
    <section className="project-section">
      <Heading title="팀장 위임" />
      <p className="muted">위임이 완료되면 새 팀장이 프로젝트 정보 수정과 팀원 초대를 관리합니다.</p>
      {candidates.length ? <form className="edit-form" onSubmit={event => {
        event.preventDefault()
        if (candidate) setConfirmTransfer(true)
      }}>
        <label>새 팀장<select value={candidateId} disabled={transfer.pending} onChange={event => {
          setCandidateId(event.target.value)
          setConfirmTransfer(false)
        }}>
          <option value="">팀원 선택</option>
          {candidates.map(item => <option key={item.id} value={item.id}>{item.username}</option>)}
        </select></label>
        {confirmTransfer && candidate && <p className="status-feedback is-warning" role="status">{candidate.username}님에게 팀장 권한을 위임할까요? 위임 후에는 프로젝트 설정을 열 수 없습니다.</p>}
        <div className="actions">
          <button ref={reviewButton} type="submit" className="primary" disabled={!candidate || transfer.pending} aria-expanded={confirmTransfer}>위임 검토</button>
          {confirmTransfer && candidate && <>
            <button ref={cancelButton} type="button" disabled={transfer.pending} onClick={() => {
              setConfirmTransfer(false)
              reviewButton.current?.focus()
            }}>위임 취소</button>
            <button type="button" disabled={transfer.pending} onClick={() => void transfer.run(async () => {
              await transferLeadership(project.id, candidate.id)
              setConfirmTransfer(false)
              location.hash = projectUrl(project, 'members')
              await reload()
            })}>위임 확정</button>
          </>}
        </div>
        <p className="status-feedback is-error" role="status">{transfer.error}</p>
      </form> : <p className="muted">위임할 수 있는 다른 팀원이 없습니다.</p>}
    </section>
    <section className="project-section">
      <Heading title="프로젝트 삭제" />
      <p className="muted">삭제하면 프로젝트가 참여 목록에서 사라집니다.</p>
      <button type="button" className="form-delete" disabled={deletion.pending} onClick={() => {
        if (!window.confirm('이 프로젝트를 삭제할까요?')) return
        void deletion.run(async () => {
          await deleteProject(project.id)
          location.hash = '#projects'
          await reload()
        })
      }}>프로젝트 삭제</button>
      <p className="status-feedback is-error" role="status">{deletion.error}</p>
    </section>
  </div>
}
