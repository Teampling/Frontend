import { exitProject } from './exitProject'
import { useLayoutEffect, useRef, useState } from 'react'
import { BannerPicker, type CoverChoice } from './BannerPicker'
import { deleteProject, editProject, saveCover, transferLeadership } from '../api/projects'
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
  const [cover, setCover] = useState<CoverChoice>()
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
          if (cover !== undefined) {
            try { await saveCover(project.id, cover) }
            catch (error) {
              setInfoFeedback('프로젝트 정보는 저장했지만 표지를 바꾸지 못했어요. 사진을 확인하고 다시 저장해 주세요.')
              await reload()
              throw error
            }
          }
          setInfoFeedback('프로젝트 정보를 저장했어요.')
          // Keep the preview until the project list has the new cover ID. Otherwise
          // switching back to a banner briefly requests the just-deleted image.
          try { await reload() }
          finally { setCover(undefined) }
        })
      }}>
        <label>프로젝트명 (필수)<input name="name" required pattern=".*\S.*" title="공백 외의 내용을 입력해 주세요." defaultValue={project.name} /></label>
        <label>소개 (선택)<textarea name="description" defaultValue={project.description} /></label>
        <DateRangeFields required initialStart={project.start_date} initialDue={project.due} />
        <BannerPicker project={project} choice={cover} onSelect={setCover} disabled={busy} />
        <button className="primary" disabled={busy}>{info.pending ? '저장 중' : '정보 저장'}</button>
      </form>
      {infoFeedback && <p className="status-feedback" role="status">{infoFeedback}</p>}
      {info.error && <p className="status-feedback is-error" role="alert">{info.error}</p>}
    </section>
    <section className="project-section">
      <a className="team-cta" href={projectUrl(project, 'members/invite')}>팀원 초대</a>
      <p className="muted">팀원 탭에서 보낸 초대를 확인하고 관리할 수 있어요.</p>
    </section>
    <section className="project-section">
      <Heading title="팀장 위임" />
      <p className="muted">위임이 끝나면 새 팀장이 프로젝트 정보 수정과 팀원 초대를 관리해요.</p>
      {candidates.length ? <form className="edit-form" onSubmit={event => {
        event.preventDefault()
        if (candidate) setConfirmTransfer(true)
      }}>
        <label>새 팀장 (필수)<select value={candidateId} disabled={busy} aria-describedby={!candidate ? 'transfer-hint' : undefined} onChange={event => {
          setCandidateId(event.target.value)
          setConfirmTransfer(false)
        }}>
          <option value="">팀원 선택</option>
          {candidates.map(item => <option key={item.id} value={item.id}>{item.username}</option>)}
        </select></label>
        {!candidate && <small className="field-hint" id="transfer-hint">새 팀장을 먼저 골라 주세요.</small>}
        {confirmTransfer && candidate && <p className="status-feedback is-warning" role="status">{candidate.username}님에게 팀장 권한을 위임할까요? 위임한 뒤에는 프로젝트 설정을 열 수 없어요.</p>}
        <div className="actions">
          <button ref={reviewButton} type="submit" className="primary" disabled={!candidate || busy} aria-expanded={confirmTransfer}
            aria-describedby={!candidate ? 'transfer-hint' : undefined}>위임 내용 확인</button>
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
            })}>{transfer.pending ? '위임 중' : '위임 확정'}</button>
          </>}
        </div>
        {transfer.error && <p className="status-feedback is-error" role="alert">{transfer.error}</p>}
      </form> : <p className="muted">위임할 수 있는 다른 팀원이 없어요.</p>}
    </section>
    <section className="project-section">
      <Heading title="프로젝트 삭제" />
      <p><strong>{project.name}</strong> 전체를 삭제하는 작업이에요. 나만 나가려면 다른 팀원에게 팀장을 위임한 뒤 팀원 탭에서 나가세요.</p>
      <p>팀장만 남아 있을 때 삭제할 수 있어요. 프로젝트, 할 일, 공지, 자료와 고정이 목록에서 사라지고 대기 중인 초대는 취소돼요.</p>
      <p>삭제하면 이 화면에서 되돌릴 수 없어요. 필요한 자료는 삭제 전에 따로 보관해 주세요.</p>
      {!solo && <p><a href={projectUrl(project, 'members')}>현재 팀원 확인</a></p>}
      {!reviewing ? <><button ref={reviewDeletion} type="button" className="form-delete" disabled={!solo || busy}
        aria-describedby={!solo ? 'delete-hint' : undefined}
        onClick={() => { setReviewName(project.name); setTypedName('') }}>삭제 전 확인</button>
        {!solo && <small className="field-hint" id="delete-hint">팀장만 남아 있을 때 삭제할 수 있어요. 다른 팀원을 먼저 내보내거나 팀장을 위임해 주세요.</small>}</> :
        <div className="team-danger">
          <label>계속하려면 프로젝트명 <strong>{project.name}</strong>을 정확히 입력해 주세요.
            <input autoFocus autoComplete="off" value={typedName} disabled={busy} onChange={event => setTypedName(event.target.value)} />
          </label>
          <div className="actions">
            <button type="button" disabled={busy} onClick={() => {
              setReviewName(undefined)
              requestAnimationFrame(() => reviewDeletion.current?.focus())
            }}>삭제 취소</button>
            <button type="button" className="form-delete" disabled={busy || !typedName || typedName !== project.name}
              aria-describedby={typedName !== project.name ? 'delete-name-hint' : undefined}
              onClick={() => void deletion.run(() => exitProject(project.id, deleteProject, removeProjectFromList))}>{deletion.pending ? '삭제 중' : '삭제 확정'}</button>
            {typedName !== project.name && <small className="field-hint" id="delete-name-hint">프로젝트명을 정확히 입력하면 삭제할 수 있어요.</small>}
          </div>
        </div>}
      {deletion.error && <p className="status-feedback is-error" role="alert">{deletion.error}</p>}
    </section>
  </div>
}