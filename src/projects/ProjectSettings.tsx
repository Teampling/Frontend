import { useLayoutEffect, useRef, useState } from 'react'
import { BannerPicker } from './BannerPicker'
import { deleteProject, editProject, transferLeadership } from '../api/projects'
import { useApiAction } from '../api/useApiAction'
import { useAuth } from '../app/AuthProvider'
import type { Project } from '../data'
import { dateRangeReversed } from '../shared/dates'
import { projectUrl } from '../shared/navigation'
import { projectMembers } from '../shared/project'
import { Heading } from '../shared/ui/Content'
import { DateRangeFields, readFields } from '../shared/ui/FormFields'

export function ProjectSettings({ project, reload, removeProjectFromList }: {
  project: Project; reload: () => Promise<void>; removeProjectFromList: (projectId: string) => Promise<void>
}) {
  const { member } = useAuth()
  const info = useApiAction()
  const transfer = useApiAction()
  const deletion = useApiAction()
  const [reviewName, setReviewName] = useState<string>()
  const [typedName, setTypedName] = useState('')
  const reviewDeletion = useRef<HTMLButtonElement>(null)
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
  const solo = project.member_records?.length === 1 && project.member_records[0].id === member.id
  const reviewing = solo && reviewName === project.name
  const busy = transfer.pending || info.pending || deletion.pending

  return <div className="project-settings studio-settings">
    <section className="project-section">
      <Heading title="프로젝트 정보" />
      <form className="edit-form" onChange={() => setInfoFeedback('')} onSubmit={event => {
        const field = readFields(event)
        const name = field('name')
        const detail = field('description')
        const start_date = field('start') || undefined
        const end_date = field('due') || undefined
        if (!name || dateRangeReversed(start_date ?? '', end_date ?? '')) return
        setInfoFeedback('')
        void info.run(async () => {
          await editProject(project.id, { name, detail, start_date, end_date, banner: field('banner') })
          setInfoFeedback('프로젝트 정보를 저장했습니다.')
          await reload()
        })
      }}>
        <label>프로젝트명<input name="name" required pattern=".*\S.*" defaultValue={project.name} /></label>
        <label>소개<textarea name="description" defaultValue={project.description} /></label>
        <DateRangeFields required initialStart={project.start_date} initialDue={project.due} />
        <BannerPicker project={project} />
        <button className="primary" disabled={busy}>정보 저장</button>
      </form>
      <p className="status-feedback" role="status">{infoFeedback}</p>
      <p className="status-feedback is-error" role="status">{info.error}</p>
    </section>
    <section className="project-section">
      <a className="team-cta" href={projectUrl(project, 'members/invite')}>팀원 초대</a>
      <p className="muted">팀원 탭에서 보낸 초대를 확인하고 관리할 수 있어요.</p>
    </section>
    <section className="project-section">
      <Heading title="팀장 위임" />
      <p className="muted">위임이 완료되면 새 팀장이 프로젝트 정보 수정과 팀원 초대를 관리합니다.</p>
      {candidates.length ? <form className="edit-form" onSubmit={event => {
        event.preventDefault()
        if (candidate) setConfirmTransfer(true)
      }}>
        <label>새 팀장<select value={candidateId} disabled={busy} onChange={event => {
          setCandidateId(event.target.value)
          setConfirmTransfer(false)
        }}>
          <option value="">팀원 선택</option>
          {candidates.map(item => <option key={item.id} value={item.id}>{item.username}</option>)}
        </select></label>
        {confirmTransfer && candidate && <p className="status-feedback is-warning" role="status">{candidate.username}님에게 팀장 권한을 위임할까요? 위임 후에는 프로젝트 설정을 열 수 없습니다.</p>}
        <div className="actions">
          <button ref={reviewButton} type="submit" className="primary" disabled={!candidate || busy} aria-expanded={confirmTransfer}>위임 검토</button>
          {confirmTransfer && candidate && <>
            <button ref={cancelButton} type="button" disabled={busy} onClick={() => {
              setConfirmTransfer(false)
              reviewButton.current?.focus()
            }}>위임 취소</button>
            <button type="button" disabled={busy} onClick={() => void transfer.run(async () => {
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
      <p><strong>{project.name}</strong> 전체를 삭제하는 작업이에요. 나만 나가려면 다른 팀원에게 팀장을 위임한 뒤 팀원 탭에서 나가세요.</p>
      <p>팀장만 남아 있을 때 삭제할 수 있어요. 모든 팀원의 목록에서 사라지고, 업무·공지·자료와 고정도 함께 삭제돼요. 대기 중인 초대는 취소돼요.</p>
      <p>완전 삭제 전에는 팀장이 서버에서 프로젝트를 복구할 수 있지만, 이 화면에서는 복구할 수 없어요. 함께 삭제된 데이터와 초대는 자동으로 복구되지 않아요.</p>
      {!solo && <p><a href={projectUrl(project, 'members')}>현재 팀원 확인</a></p>}
      {!reviewing ? <button ref={reviewDeletion} type="button" className="form-delete" disabled={!solo || busy}
        onClick={() => { setReviewName(project.name); setTypedName('') }}>삭제 검토</button> :
        <div className="team-danger">
          <label>계속하려면 프로젝트명 <strong>{project.name}</strong>을 정확히 입력하세요.
            <input autoFocus autoComplete="off" value={typedName} disabled={busy} onChange={event => setTypedName(event.target.value)} />
          </label>
          <div className="actions">
            <button type="button" disabled={busy} onClick={() => {
              setReviewName(undefined)
              requestAnimationFrame(() => reviewDeletion.current?.focus())
            }}>삭제 취소</button>
            <button type="button" className="form-delete" disabled={busy || !typedName || typedName !== project.name}
              onClick={() => void deletion.run(async () => {
                const from = location.hash
                await deleteProject(project.id)
                const refreshing = removeProjectFromList(project.id)
                if (location.hash === from) location.hash = '#projects'
                await refreshing
              })}>삭제 확정</button>
          </div>
        </div>}
      {deletion.error && <p className="status-feedback is-error" role="alert">{deletion.error}</p>}
    </section>
  </div>
}
