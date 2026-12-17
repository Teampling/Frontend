import type { ReactNode } from 'react'
import type { WorkEvent } from '../api/work'
import type { Project, Task } from '../data'
import type { Issue, IssueUpdate } from './api'
import { RevisionComparison } from './RevisionComparison'
import { ResponseForm } from './RevisionForms'
import { requiredRemaining, responseEvents, reviewEvents } from './revisionEvents'
import { memberLabel } from '../tasks/model'
import { isKnownProjectMember } from '../shared/project'
import './revisions.css'

type Props = {
  project: Project; task: Pick<Task, 'assignee_ids' | 'author_id' | 'reviewer_id' | 'review_status'>; workId: string; memberId: string; events: WorkEvent[]
  issues?: Issue[]; loadError: string; blocked: boolean; waiting: boolean
  flowId?: string; cardId?: (issue: Issue) => string; upload?: ReactNode; rereview?: ReactNode; startFlow?: (issue: Issue) => void
  retry: () => void; onChange: (issue: Issue, change: IssueUpdate) => Promise<boolean>
}

const labels = { open: '수정 대기', responded: '검토 대기', resolved: '해결됨' }

export function RevisionPanel({ project, task, workId, memberId, events, issues, loadError, blocked, waiting, retry, onChange, flowId, cardId, upload, rereview, startFlow }: Props) {
  const outstanding = issues && requiredRemaining(issues)
  const materials = reviewEvents(events)
  const latestRequest = materials.find(event => event.kind === 'request')
  const resolutions = new Set(events.filter(event => event.kind === 'revision_resolved').map(event => event.body))
  const resultVersions = new Map(materials.filter(event => event.kind === 'result').map(event => [event.version, event]))
  const name = (id: string) => memberLabel(project, id)
  const assignees = task.assignee_ids ?? []
  const current = assignees.filter(id => isKnownProjectMember(project, id))
  const canTransfer = Boolean(memberId && [task.author_id, task.reviewer_id, project.leader_id].includes(memberId))
  return <section className="rv-panel" aria-label="수정 요청">
    <div className="rv-heading">
      <h3>수정 요청{outstanding ? <span> · 필수 {outstanding}개 남음</span> : null}</h3>
      {loadError && <button type="button" onClick={retry} className="rv-secondary">목록 다시 불러오기</button>}
    </div>
    {outstanding ? <p className="rv-warning" role="status">필수 수정 요청을 해결할 때까지 승인하거나 제출할 수 없어요.</p> : null}
    {loadError && <p role="alert">{loadError}</p>}
    {!issues && !loadError && <p role="status">수정 요청을 불러오는 중…</p>}
    {issues?.length === 0 && <p className="rv-hint">등록된 수정 요청이 없어요. 검토 화면에서 수정 요청을 보낼 수 있어요.</p>}
    {([true, false] as const).map(requiredGroup => {
      const group = issues?.filter(issue => (issue.required !== false) === requiredGroup) ?? []
      if (!group.length) return null
      return <section key={String(requiredGroup)} className="tp-revision-group" data-required={requiredGroup}
        aria-label={requiredGroup ? '필수 수정 요청' : '선택 수정 요청'}>
        <h4>{requiredGroup ? '필수 수정 요청' : '선택 수정 요청'} <small>{group.length}</small></h4>
        {!requiredGroup && <p className="rv-hint">선택 수정 요청은 승인이나 제출을 막지 않아요.</p>}
        <ul className="rv-list">{group.map(issue => {
        const ownerActive = assignees.includes(issue.owner_id) &&
          (!project.member_records || current.includes(issue.owner_id))
        const resolve = issue.status === 'responded' && task.reviewer_id === memberId &&
          (issue.reviewer_id === memberId || issue.owner_id !== memberId)
        const required = issue.required !== false
        const approved = task.review_status === 'approved'
        // Required reopen may invalidate an approval; mirror the API's exact resolution binding.
        const bound = latestRequest && resolutions.has(`${issue.id} ${issue.revision} ${latestRequest.id}`)
        const reviewerCanReopen = issue.status === 'resolved' && task.reviewer_id === memberId && issue.reviewer_id === memberId
        const reopen = reviewerCanReopen && (!required || ownerActive && (!approved || bound))
        const ownWork = Boolean(memberId && issue.owner_id === memberId && ownerActive)
        const guided = required && ownWork && !waiting && issue.status !== 'resolved'
        const canWork = ownWork && issue.status === 'open'
        const candidates = responseEvents(materials, issue.response ?? issue.source, memberId)
        const response = <ResponseForm key={issue.revision} issue={issue} pending={blocked} canAddMaterial={!waiting}
          inline={guided} events={candidates} save={change => onChange(issue, change)} />
        return <li key={issue.id} id={cardId?.(issue)} tabIndex={-1} data-workflow={guided || undefined}>
        <div className="rv-meta">
          <strong>{issue.source.content_type === 'application/pdf' && `${issue.page}쪽 · `}{issue.region}</strong>
          <span data-status={issue.status}>{required ? '필수 수정 요청' : '선택 수정 요청'} · {labels[issue.status]}</span>
        </div>
        <p>{issue.requested_change}</p>
        <small>담당자 {name(issue.owner_id)} · 검토자 {name(issue.reviewer_id)}</small>
        {issue.response && <p><strong>{issue.status === 'open' ? '이전에 고친 내용' : '고친 내용'}
          {issue.response.content_type === 'application/pdf' && ` · ${issue.response_page}쪽`}</strong>
          <br />{issue.changed_location}</p>}
        <RevisionComparison projectId={project.id} workId={workId} issue={issue}
          relatedResult={issue.source.kind === 'request' && issue.source.version
            ? resultVersions.get(issue.source.version) : undefined} />
        {waiting && canWork && <small>새 결과 등록은 {name(issue.reviewer_id)}님의 검토가 끝난 후 가능해요.</small>}
        {guided ? <ol className="tp-correction-steps" aria-label="필수 수정 요청 순서">
          <li><h5>1. 수정본 파일 올리기</h5>{issue.status === 'responded' ? <p>연결된 수정본을 올렸어요.</p>
            : flowId === issue.id && upload ? upload : startFlow && <button type="button" onClick={() => startFlow(issue)}>이 요청에 수정본 올리기</button>}</li>
          <li><h5>2. 변경 위치·내용 적고 연결</h5>{issue.status === 'responded' ? <p>변경 내용을 연결했어요.</p> : response}</li>
          <li><h5>3. 다시 검토 요청</h5>{issue.status === 'responded' ? flowId === issue.id ? rereview
            : startFlow && <button type="button" onClick={() => startFlow(issue)}>이어서 검토 요청</button>
            : <p>변경 내용을 연결하면 다시 검토를 요청할 수 있어요.</p>}</li>
        </ol> : canWork && response}
        {issue.status === 'open' && !ownerActive && canTransfer && (current.length ? <form key={issue.revision} onSubmit={e => {
          e.preventDefault()
          const owner = new FormData(e.currentTarget).get('owner')
          if (!blocked && typeof owner === 'string' && current.includes(owner)) {
            void onChange(issue, { action: 'transfer_owner', revision: issue.revision, owner_id: owner })
          }
        }}>
          <label>새 담당자 <select name="owner" defaultValue="" required disabled={blocked}>
            <option value="">담당자 선택</option>
            {current.map(id => <option key={id} value={id}>{name(id)}</option>)}
          </select></label>
          <button type="submit" disabled={blocked}>담당 바꾸기</button>
        </form> : <p>할 일에 새 담당자를 먼저 배정해 주세요.</p>)}
        {reviewerCanReopen && !reopen && <p className="rv-hint">{!ownerActive
          ? '현재 담당자가 바뀌었어요. 새 수정 요청을 보내 주세요.' : '이 요청은 현재 승인 대상이 아니어서 다시 열 수 없어요.'}</p>}
        {reopen && required && <small>다시 열면 담당자에게 돌아가고 승인 전 필수 수정 요청이 남아요.</small>}
        {(resolve || reopen) &&
          <button type="button" className={issue.status === 'resolved' ? 'rv-secondary' : undefined} disabled={blocked}
            onClick={() => void onChange(issue, { action: issue.status === 'responded' ? 'resolve' : 'reopen', revision: issue.revision })}>
            {issue.status === 'responded' ? '해결 처리' : '다시 열기'}
          </button>}
        </li>
        })}</ul>
      </section>
    })}
  </section>
}
