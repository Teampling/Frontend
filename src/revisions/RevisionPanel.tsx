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
  project: Project; task: Pick<Task, 'assignee_ids' | 'author_id' | 'reviewer_id'>; workId: string; memberId: string; events: WorkEvent[]
  issues?: Issue[]; loadError: string; blocked: boolean; waiting: boolean
  retry: () => void; onChange: (issue: Issue, change: IssueUpdate) => Promise<boolean>
}

const labels = { open: '수정 대기', responded: '확인 대기', resolved: '해결됨' }

export function RevisionPanel({ project, task, workId, memberId, events, issues, loadError, blocked, waiting, retry, onChange }: Props) {
  const outstanding = issues && requiredRemaining(issues)
  const materials = reviewEvents(events)
  const resultVersions = new Map(materials.filter(event => event.kind === 'result').map(event => [event.version, event]))
  const name = (id: string) => memberLabel(project, id)
  const assignees = task.assignee_ids ?? []
  const current = assignees.filter(id => isKnownProjectMember(project, id))
  const canTransfer = [task.author_id, task.reviewer_id, project.leader_id].includes(memberId)
  return <section className="rv-panel" aria-label="페이지별 수정 지적">
    <div className="rv-heading">
      <h3>페이지별 수정 지적{outstanding ? <span> · 필수 {outstanding}개 남음</span> : null}</h3>
      {loadError && <button type="button" onClick={retry} className="rv-secondary">목록 다시 불러오기</button>}
    </div>
    {outstanding ? <p className="rv-warning" role="status">필수 수정을 해결할 때까지 승인하거나 제출할 수 없어요.</p> : null}
    {loadError && <p role="alert">{loadError}</p>}
    {!issues && !loadError && <p role="status">수정 지적을 불러오는 중…</p>}
    {issues?.length === 0 && <p className="rv-hint">등록된 수정 지적이 없습니다.</p>}
    {!!issues?.length && <ul className="rv-list">
      {issues.map(issue => {
        const ownerActive = assignees.includes(issue.owner_id) &&
          (!project.member_records || current.includes(issue.owner_id))
        const resolve = issue.status === 'responded' && task.reviewer_id === memberId &&
          (issue.reviewer_id === memberId || issue.owner_id !== memberId)
        const reopen = issue.status === 'resolved' && task.reviewer_id === memberId && issue.reviewer_id === memberId
        return <li key={issue.id}>
        <div className="rv-meta">
          <strong>{issue.source.content_type === 'application/pdf' && `${issue.page}쪽 · `}{issue.region}</strong>
          <span data-status={issue.status}>{issue.required === false ? '의견' : '필수 수정'} · {labels[issue.status]}</span>
        </div>
        <p>{issue.requested_change}</p>
        <small>담당 {name(issue.owner_id)} · 검토 {name(issue.reviewer_id)}</small>
        {issue.response && <p><strong>{issue.status === 'open' ? '이전 수정 결과' : '수정 결과'}
          {issue.response.content_type === 'application/pdf' && ` · ${issue.response_page}쪽`}</strong>
          <br />{issue.changed_location}</p>}
        <RevisionComparison projectId={project.id} workId={workId} issue={issue}
          relatedResult={issue.source.kind === 'request' && issue.source.version
            ? resultVersions.get(issue.source.version) : undefined} />
        {issue.status === 'open' && issue.owner_id === memberId && task.assignee_ids?.includes(memberId) && <>
          {waiting && <small>새 결과 등록은 {name(issue.reviewer_id)}님의 검토가 끝난 후 가능해요.</small>}
          <ResponseForm key={issue.revision} issue={issue} pending={blocked} canAddMaterial={!waiting}
            events={responseEvents(materials, issue.response ?? issue.source, memberId)} save={change => onChange(issue, change)} />
        </>}
        {issue.status === 'open' && !ownerActive && canTransfer && (current.length ? <form key={issue.revision} onSubmit={e => {
          e.preventDefault()
          const owner = new FormData(e.currentTarget).get('owner')
          if (!blocked && typeof owner === 'string' && current.includes(owner)) {
            void onChange(issue, { action: 'transfer_owner', revision: issue.revision, owner_id: owner })
          }
        }}>
          <label>새 수정 담당자 <select name="owner" defaultValue="" required disabled={blocked}>
            <option value="">담당자 선택</option>
            {current.map(id => <option key={id} value={id}>{name(id)}</option>)}
          </select></label>
          <button type="submit" disabled={blocked}>수정 담당 바꾸기</button>
        </form> : <p>할 일에 새 담당자를 먼저 배정해 주세요.</p>)}
        {(resolve || reopen) &&
          <button type="button" className={issue.status === 'resolved' ? 'rv-secondary' : undefined} disabled={blocked}
            onClick={() => void onChange(issue, { action: issue.status === 'responded' ? 'resolve' : 'reopen', revision: issue.revision })}>
            {issue.status === 'responded' ? '해결 처리' : '다시 열기'}
          </button>}
        </li>
      })}
    </ul>}
  </section>
}
