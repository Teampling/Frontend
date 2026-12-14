import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { ApiError, apiErrorMessage, isAccessFailure } from '../api/client'
import { getActivity, type WorkEvent } from '../api/work'
import type { Project, Task } from '../data'
import { projectMembers } from '../shared/project'
import { revisionApi, type Issue } from './api'
import { RevisionComparison } from './RevisionComparison'
import { NewIssueForm, ResponseForm } from './RevisionForms'
import { hasOpenRevisions, responseEvents, reviewEvents } from './revisionEvents'
import './revisions.css'

type Props = { project: Project; task: Task; memberId: string; events: WorkEvent[] }

const labels = { open: '수정 대기', responded: '확인 대기', resolved: '해결됨' }

export function RevisionPanel(props: Props) {
  return <Panel key={JSON.stringify([props.project.id, props.task.id, props.memberId])} {...props} />
}

function Panel({ project, task, memberId, events }: Props) {
  const api = useMemo(() => revisionApi(project.id, task.id), [project.id, task.id])
  const [issues, setIssues] = useState<Issue[]>()
  const [extraEvents, setExtraEvents] = useState<WorkEvent[]>([])
  const [notice, setNotice] = useState('')
  const [mutationError, setMutationError] = useState('')
  const [loadError, setLoadError] = useState('')
  const [saving, setSaving] = useState(false)
  const [refreshing, setRefreshing] = useState(false)
  const busy = saving || refreshing
  const reading = useRef<AbortController | null>(null)
  const working = useRef<AbortController | null>(null)
  const needsActivity = useRef(false)
  const materials = useMemo(() => {
    const uniqueEvents = new Map([...extraEvents, ...events].map(event => [event.id, event]))
    return reviewEvents([...uniqueEvents.values()])
  }, [events, extraEvents])
  const activityHead = useMemo(() => reviewEvents(events)[0]?.id, [events])
  const head = materials[0]?.id
  const sources = materials.filter(event => event.kind !== 'request' || event.reviewer_id === memberId)
  const assignees = task.assignee_ids ?? []
  const members = projectMembers(project)
  const name = (id: string) => {
    const member = members.find(person => person.id === id)
    if (!member) return id === memberId ? '나' : '알 수 없는 팀원'
    return members.some(person => person.id !== id && person.username === member.username)
      ? `${member.username} (${id.slice(-6)})` : member.username
  }

  const refresh = useCallback(async (manual: boolean) => {
    if (manual) needsActivity.current = true
    const includeActivity = needsActivity.current
    reading.current?.abort()
    const controller = new AbortController()
    reading.current = controller
    const { signal } = controller
    setRefreshing(true)
    const isCurrent = () => !signal.aborted && reading.current === controller
    const handleError = (error: unknown) => {
      if (!isCurrent()) return
      setLoadError(apiErrorMessage(error))
      if (isAccessFailure(error)) {
        controller.abort()
        working.current?.abort()
        working.current = null
        setSaving(false)
        setIssues(undefined)
        setExtraEvents([])
        setNotice('')
        setMutationError('')
      }
    }

    try {
      const [items, activity] = await Promise.all([
        api.list(signal).catch(handleError),
        includeActivity ? getActivity(project.id, task.id, signal).catch(handleError) : undefined,
      ])
      if (!isCurrent() || !items || (includeActivity && !activity)) return
      setIssues(items)
      if (activity) {
        needsActivity.current = false
        setExtraEvents(activity.events)
      }
      setLoadError('')
    } finally {
      if (reading.current === controller) {
        reading.current = null
        setRefreshing(false)
      }
    }
  }, [api, project.id, task.id])

  useEffect(() => {
    void refresh(false)
    return () => reading.current?.abort()
  }, [refresh, activityHead])

  useEffect(() => () => working.current?.abort(), [])

  async function perform(operation: (signal: AbortSignal) => Promise<Issue>, success: string) {
    if (working.current || reading.current) return false
    const controller = new AbortController()
    const { signal } = controller
    working.current = controller
    setSaving(true)
    setMutationError('')
    setNotice('')
    try {
      const updated = await operation(signal)
      if (signal.aborted) return false
      setIssues(previous => [updated, ...(previous ?? []).filter(issue => issue.id !== updated.id)]
        .sort((a, b) => b.created_at.localeCompare(a.created_at) || b.id.localeCompare(a.id)))
      // An activity update can start a new read while this write is pending.
      if (reading.current) void refresh(false)
      setNotice(success)
      return true
    } catch (error) {
      if (signal.aborted) return false
      setMutationError(apiErrorMessage(error))
      if (isAccessFailure(error) || (error instanceof ApiError && error.status === 409)) await refresh(true)
      return false
    } finally {
      if (!signal.aborted) {
        working.current = null
        setSaving(false)
      }
    }
  }

  const unresolved = issues?.filter(issue => issue.status !== 'resolved').length
  const resultVersions = useMemo(() => new Map(materials.filter(event => event.kind === 'result')
    .map(event => [event.version, event])), [materials])

  return <section className="rv-panel" aria-label="페이지별 수정 지적">
    <div className="rv-heading">
      <h3>페이지별 수정 지적{unresolved ? <span> · 미해결 {unresolved}건</span> : null}</h3>
      <button type="button" onClick={() => void refresh(true)} disabled={busy} className="rv-secondary">목록 새로고침</button>
    </div>
    {issues && hasOpenRevisions(issues) &&
      <p className="rv-warning" role="status">아직 해결되지 않은 지적이 {unresolved}건 있습니다. 승인 전에 수정 결과를 확인하세요.</p>}
    {loadError && <p role="alert">{loadError}</p>}
    {mutationError && <p role="alert">{mutationError}</p>}
    {notice && <p role="status">{notice}</p>}
    {!issues && !loadError && <p role="status">수정 지적을 불러오는 중…</p>}
    {issues?.length === 0 && <p className="rv-hint">등록된 수정 지적이 없습니다.</p>}
    {issues && task.reviewer_id === memberId && head && sources.length > 0 && assignees.length > 0 &&
      <NewIssueForm events={sources} head={head} owners={assignees.map(id => ({ id, label: name(id) }))}
        pending={busy} save={data => perform(signal => api.create(data, signal), '수정 지적을 등록했습니다.')} />}
    {issues && task.reviewer_id === memberId && assignees.length === 0 &&
      <p className="rv-hint">지적을 등록하려면 작업에 담당자가 지정되어야 합니다.</p>}
    {!!issues?.length && <ul className="rv-list">
      {issues.map(issue => <li key={issue.id}>
        <div className="rv-meta">
          <strong>{issue.page}쪽 · {issue.region}</strong>
          <span data-status={issue.status}>{labels[issue.status]}</span>
        </div>
        <p>{issue.requested_change}</p>
        <small>담당 {name(issue.owner_id)} · 검토 {name(issue.reviewer_id)}</small>
        {issue.response && <p><strong>{issue.status === 'open' ? '이전 수정 결과' : '수정 결과'} · {issue.response_page}쪽</strong>
          <br />{issue.changed_location}</p>}
        <RevisionComparison projectId={project.id} workId={task.id} issue={issue}
          relatedResult={issue.source.kind === 'request' && issue.source.version
            ? resultVersions.get(issue.source.version) : undefined} />
        {issue.status === 'open' && issue.owner_id === memberId && assignees.includes(memberId) &&
          <ResponseForm key={issue.revision} issue={issue} pending={busy}
            events={responseEvents(materials, issue.response ?? issue.source, memberId)}
            save={data => perform(signal => api.update(issue.id, data, signal), '수정 결과를 연결했습니다.')} />}
        {issue.reviewer_id === memberId && issue.status !== 'open' &&
          <button type="button" className={issue.status === 'resolved' ? 'rv-secondary' : undefined} disabled={busy}
            onClick={() => {
              const action = issue.status === 'responded' ? 'resolve' : 'reopen'
              void perform(signal => api.update(issue.id, { action, revision: issue.revision }, signal),
                action === 'resolve' ? '지적을 해결 처리했습니다.' : '지적을 다시 열었습니다.')
            }}>{issue.status === 'responded' ? '해결 처리' : '다시 열기'}</button>}
      </li>)}
    </ul>}
  </section>
}