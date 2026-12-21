import { useEffect, useEffectEvent, useId, useLayoutEffect, useRef, useState, useSyncExternalStore, type ReactNode } from 'react'
import { apiErrorMessage, apiRequest, isAccessFailure, sessionTokens, subscribeSession } from '../api/client'
import { getActivity, postActivity, uploadAttachment, type Activity, type ActivityInput } from '../api/work'
import type { Project, Task } from '../data'
import { revisionApi, type Issue, type IssueUpdate, type NewIssue } from '../revisions/api'
import type { ChangeDraft } from '../revisions/RevisionForms'
import { RevisionPanel } from '../revisions/RevisionPanel'
import { awaitingRequiredResponse, requiredRemaining, revisionSources, reviewEvents } from '../revisions/revisionEvents'
import { projectMembers } from '../shared/project'
import { observeVisibleRefresh } from '../submission/freshness'
import { ActivityFeed, ChangeHistory, Checklist } from './ActivityFeed'
import { contributor, memberLabel } from './model'
import { publishAttachmentDraft, stageAttachment } from './taskAttachments'
import { createActivityDraftStore, currentChange, expectedMaterial, reviewSnapshot, reviewUrl, waitingForActiveReviewer, type ComposeKind, type ReviewTarget } from './taskReview'
import { TaskReviewPanel } from './TaskReviewPanel'
import { SmartText } from '../shared/ui/SmartText'
import { teamDay } from './taskDates'
import { detailCounts, nextTaskAction, type DetailTab } from './taskDetailFlow'
import { NextTaskAction, TaskActivityTabs } from './TaskActivityTabs'
import { CommentComposer, RequestFields, RequestTarget, ResultComposer } from './TaskComposers'
import { TaskMaterial, TaskUpload, describeMaterial } from './TaskMaterial'
import { TaskSubmissionSummary } from './TaskSubmissionSummary'

export { currentResult } from './TaskMaterial'

type DetailTask = Task & { start_at?: string }
type Props = {
  project: Project; task: DetailTask; memberId: string; pending: boolean; children?: ReactNode
  header?: (current: DetailTask, waiting: boolean, titleId: string) => ReactNode
  overview?: (current: DetailTask, blocked: boolean) => ReactNode
  stage?: (current: DetailTask, busy: boolean, refresh: () => Promise<void>, canComplete: boolean) => ReactNode
  complete?: (current: DetailTask, busy: boolean, refresh: () => Promise<void>) => Promise<boolean> | undefined
  coordination?: (current: DetailTask, summary: HTMLDivElement | null) => ReactNode
  update: (request: () => Promise<unknown>, onError?: (message: string) => void) => Promise<boolean>
}
type Work = Omit<Task, 'status' | 'due' | 'state'> & { state: 'planned' | 'doing' | 'done' }
type Surface = ComposeKind | 'attachment' | 'review' | 'issues' | 'checklist'
type Latest = { work: Work; activity: Activity; issues?: Issue[]; issueError: string }
type FocusRecovery = { from: HTMLElement; tab: DetailTab; destination: string; fallback?: string }
const workStatus = { planned: '할 일', doing: '진행 중', done: '완료' } as const
const draftStore = createActivityDraftStore()
subscribeSession(() => { if (!sessionTokens()) draftStore.clear() })

function sameTarget(a: ReviewTarget | undefined, b: ReviewTarget | undefined) {
  return Boolean(a && b && a.headId === b.headId && a.material.result_event_id === b.material.result_event_id &&
    a.material.attachment_event_id === b.material.attachment_event_id)
}

export function TaskActivity({ project, task, memberId, pending, update, header, children, overview, stage, complete, coordination }: Props) {
  const [latest, setLatest] = useState<Latest>()
  const [phase, setPhase] = useState<'loading' | 'ready' | 'failed'>('loading')
  const [accessDenied, setAccessDenied] = useState(false)
  const [mode, setMode] = useState<'result' | 'request'>()
  const [tab, setTab] = useState<DetailTab>('overview')
  const [summary, setSummary] = useState<HTMLDivElement | null>(null)
  const [flowId, setFlowId] = useState<string>()
  const [target, setTarget] = useState<{ id: string }>()
  const [requestTarget, setRequestTarget] = useState<ReviewTarget>()
  const [recovery, setRecovery] = useState<FocusRecovery>()
  const uid = useId()
  const id = (suffix: string) => `${uid}-${suffix}`
  const cardId = (issue: Issue) => id(`issue-${issue.id}`)
  function reveal(next: DetailTab, focus: string) {
    setTab(next)
    setTarget({ id: focus })
  }
  useLayoutEffect(() => {
    if (!target) return
    const el = document.getElementById(target.id)
    el?.focus({ preventScroll: true })
    el?.scrollIntoView({ block: 'nearest' })
  }, [target])
  const draftKey = JSON.stringify([memberId, project.id, task.id])
  const { drafts, operation } = useSyncExternalStore(draftStore.subscribe, () => draftStore.get(draftKey), draftStore.empty)
  const hadSend = useRef(Boolean(operation))
  const [changeDraft, setChangeDraft] = useState<ChangeDraft>()
  const [error, setError] = useState('')
  const [writeErrors, setWriteErrors] = useState<Partial<Record<Surface, string>>>({})
  const [decisionFailed, setDecisionFailed] = useState(false)
  const [fileDraft, setFileDraft] = useState<File>()
  const [fileError, setFileError] = useState('')
  const [publishing, setPublishing] = useState(false)
  const reading = useRef<AbortController | null>(null)
  const mutation = useRef(false)
  const mounted = useRef(false)
  const filePicker = useRef<HTMLInputElement>(null)
  const fileButton = useRef<HTMLButtonElement>(null)
  const comment = useRef<HTMLTextAreaElement>(null)
  const linkField = useRef<HTMLInputElement>(null)
  const uploadCue = useRef<HTMLParagraphElement>(null)
  const [published, setPublished] = useState('')
  const [saving, setSaving] = useState(false)
  const p = project.id, w = task.id, revisions = revisionApi(p, w)
  const work = latest?.work ?? task
  const freshTask: DetailTask = latest ? { ...task, ...latest.work, start_at: work.start_date ?? task.start_at,
    start_date: work.start_date ? teamDay(work.start_date) : task.start_date,
    due: work.end_date ? teamDay(work.end_date) : task.due, status: workStatus[latest.work.state] } : task
  const data = latest?.activity
  const issues = latest?.issues
  const waiting = waitingForActiveReviewer(work, project)
  const reviewerDeparted = !waiting && work.review_status === 'requested'
  const changes = work.review_status === 'changes'
  const snapshot = waiting && data ? reviewSnapshot(data) : undefined
  const decide = Boolean(waiting && memberId && work.reviewer_id === memberId &&
    (!data || snapshot?.request.reviewer_id === memberId))
  const collaborator = contributor(work, memberId)
  const submitWork = collaborator && !waiting && (latest ? latest.work.state !== 'done' : task.status !== '완료')
  const reviewers = projectMembers(project).filter(person => person.id !== memberId)
  const requestLabel = reviewerDeparted ? '새 검토자에게 요청' : changes ? '다시 검토 요청' : '검토 요청'
  const blocked = pending || saving || Boolean(operation) || phase !== 'ready'
  const openRequired = issues && awaitingRequiredResponse(issues)
  const remaining = issues && requiredRemaining(issues)
  const previousChange = changes && data ? currentChange(data.events) : undefined
  const lastMaterial = data && reviewEvents(data.events)[0]
  const newestTarget = data && { material: expectedMaterial(data.events), headId: lastMaterial?.id ?? null }
  const selectedTarget = drafts.request.target ?? requestTarget
  const targetStale = !sameTarget(selectedTarget, newestTarget)

  function rememberFocus(destination: string, fallback?: string) {
    const from = document.activeElement
    return () => {
      if (mounted.current && from instanceof HTMLElement && from !== document.body &&
        (document.activeElement === from || document.activeElement === document.body)) setRecovery({ from, tab, destination, fallback })
    }
  }
  useLayoutEffect(() => {
    if (!recovery || blocked) return
    const active = document.activeElement
    if (tab !== recovery.tab || active !== document.body && active !== recovery.from) { setRecovery(undefined); return }
    if (recovery.from.getClientRects().length) return
    for (const candidate of [recovery.destination, recovery.fallback, id('tab-' + tab)]) {
      const node = candidate && document.getElementById(candidate)
      if (node && node.getClientRects().length && !node.matches(':disabled')) { node.focus(); break }
    }
    setRecovery(undefined)
  })
  useEffect(() => {
    if (!recovery) return
    const cancel = (event: FocusEvent) => { if (event.target !== recovery.from) setRecovery(undefined) }
    document.addEventListener('focusin', cancel)
    return () => document.removeEventListener('focusin', cancel)
  }, [recovery])

  async function read(signal: AbortSignal): Promise<Latest> {
    const [work, activity, review] = await Promise.all([
      apiRequest<Work>(`/project/${encodeURIComponent(p)}/work/${encodeURIComponent(w)}`, { signal, cache: 'no-store' }),
      getActivity(p, w, signal),
      revisions.list(signal).then(issues => ({ issues, issueError: '' }), cause => {
        if (signal.aborted || isAccessFailure(cause)) throw cause
        return { issues: undefined, issueError: apiErrorMessage(cause) }
      }),
    ])
    return { work, activity, ...review }
  }

  function accept(next: Latest) {
    setLatest(next)
    setPhase('ready')
    setAccessDenied(false)
    setDecisionFailed(false)
    if (!contributor(next.work, memberId)) {
      draftStore.discardResults(draftKey)
      setRequestTarget(undefined)
      setFileDraft(undefined)
      setFileError('')
    }
  }

  function failed(cause: unknown) {
    setPhase('failed')
    setError(apiErrorMessage(cause))
    if (isAccessFailure(cause)) {
      setLatest(undefined)
      setAccessDenied(true)
      draftStore.forget(draftKey)
      setChangeDraft(undefined)
      setRequestTarget(undefined)
      setMode(undefined)
      setFileDraft(undefined)
      setFileError('')
      setPublished('')
      setWriteErrors({})
    }
  }

  const refreshVisible = useEffectEvent(() => { void refresh() })
  async function refresh(supersede = false) {
    if (!mounted.current || mutation.current || (reading.current && !supersede)) return
    reading.current?.abort()
    const controller = new AbortController()
    reading.current = controller
    try {
      const next = await read(controller.signal)
      if (!controller.signal.aborted) accept(next)
    } catch (cause) {
      if (!controller.signal.aborted) failed(cause)
    } finally {
      if (reading.current === controller) reading.current = null
    }
  }
  useEffect(() => {
    mounted.current = true
    refreshVisible()
    const stop = observeVisibleRefresh(refreshVisible)
    return () => {
      mounted.current = false
      reading.current?.abort()
      reading.current = null
      stop()
    }
  }, [p, w, memberId])
  useEffect(() => { refreshVisible() }, [task.review_status, task.attachment_count, task.comment_count, task.status, task.author_id, task.assignee_ids?.join()])
  useEffect(() => {
    const settled = hadSend.current && !operation
    hadSend.current = Boolean(operation)
    if (settled && !mutation.current) {
      // The POST may belong to a previous mount; supersede any read started before it settled.
      reading.current?.abort()
      reading.current = null
      refreshVisible()
    }
  }, [operation])

  function writeError(surface: Surface, message = '') {
    setWriteErrors(previous => ({ ...previous, [surface]: message }))
  }

  async function perform(surface: Surface, operation: (current: Latest, signal: AbortSignal) => Promise<unknown>) {
    if (pending || mutation.current || accessDenied || !memberId) return false
    mutation.current = true
    reading.current?.abort()
    const controller = new AbortController()
    reading.current = controller
    setSaving(true)
    writeError(surface)
    let saved = false
    try {
      const next = await read(controller.signal)
      if (controller.signal.aborted) return false
      accept(next)
      saved = await update(() => operation(next, controller.signal), message => writeError(surface, message))
      return saved
    } catch (cause) {
      if (!controller.signal.aborted) failed(cause)
      return false
    } finally {
      mutation.current = false
      if (reading.current === controller) reading.current = null
      if (!controller.signal.aborted) {
        setSaving(false)
        void refresh()
      }
    }
  }

  function requireEditable(current: Latest) {
    if (!contributor(current.work, memberId) || waitingForActiveReviewer(current.work, project) ||
      current.work.state === 'done') {
      throw new Error('할 일 상태나 권한이 바뀌었어요. 최신 상태를 확인하세요.')
    }
  }

  async function decideReview(action: 'approve' | 'changes', requestId: string, reason: string, issue?: NewIssue) {
    if (blocked || !decide || snapshot?.request.id !== requestId) return false
    const restore = rememberFocus(id('decision'))
    const saved = await perform('review', (current, signal) => {
      if (current.activity.review_request_id !== requestId || current.work.review_status !== 'requested' ||
        current.work.reviewer_id !== memberId) throw new Error('검토 요청이 바뀌었어요. 최신 요청을 확인하세요.')
      if (action === 'approve' && (!current.issues || requiredRemaining(current.issues))) {
        throw new Error('남은 필수 수정 요청을 해결한 후 승인할 수 있어요.')
      }
      if (action === 'changes' && reviewEvents(current.activity.events)[0]?.id !== (issue?.expected_head_id ?? lastMaterial?.id)) {
        throw new Error('검토할 버전이 바뀌었어요. 최신 결과를 확인하세요.')
      }
      if (issue) return revisions.create(issue, signal)
      return postActivity(p, w, { kind: action, body: reason, review_request_id: requestId })
    })
    if (mounted.current && !saved) setDecisionFailed(true)
    if (saved && (action === 'approve' || issue?.required !== false)) restore()
    return saved
  }

  async function changeIssue(issue: Issue, change: IssueUpdate) {
    return perform('issues', (current, signal) => {
      if (!current.issues?.some(item => item.id === issue.id && item.revision === change.revision)) {
        throw new Error('수정 요청이 바뀌었어요. 최신 내용을 확인하세요.')
      }
      return revisions.update(issue.id, change, signal)
    })
  }

  async function publish() {
    if (blocked || mutation.current || !fileDraft) return
    const restore = rememberFocus(id('upload-result'))
    setPublishing(true)
    setFileError('')
    if (await publishAttachmentDraft(fileDraft, file => perform('attachment', current => {
      requireEditable(current)
      return uploadAttachment(p, w, file)
    }))) {
      setFileDraft(undefined)
      setPublished(`${fileDraft.name} 파일을 팀에 올렸어요.`)
      restore()
    }
    setPublishing(false)
  }

  async function send(action: ComposeKind) {
    if (blocked || mutation.current || (action !== 'comment' && !submitWork)) return
    const draft = drafts[action]
    const text = draft.body.trim()
    const url = action === 'comment' ? '' : draft.url.trim()
    const link = url ? reviewUrl(url) : undefined
    if (!text && !url) { writeError(action, action === 'comment' ? '댓글 내용을 입력해 주세요.' : '내용 또는 결과 링크를 입력해 주세요.'); if (action === 'comment') comment.current?.focus(); return }
    if (url && !link) return writeError(action, 'http 또는 https 주소를 입력해 주세요.')
    if (action === 'request' && !reviewers.some(person => person.id === draft.reviewer)) return writeError(action, '검토자를 선택해 주세요.')
    const fields = { body: text, ...(link && { url: link }) }
    let input: ActivityInput
    if (action === 'request') {
      if (!selectedTarget || targetStale) return writeError(action, '바뀐 검토 대상을 확인한 뒤 다시 보내 주세요.')
      input = { ...fields, kind: action, reviewer_id: draft.reviewer, expected_material: selectedTarget.material }
    } else input = { ...fields, kind: action }
    const token = draftStore.begin(draftKey, action, draft)
    if (!token) return
    const restore = rememberFocus(id('decision'))
    try {
      const saved = await perform(action, async current => {
        if (action !== 'comment') requireEditable(current)
        if (input.kind === 'request') {
          if (!current.issues || awaitingRequiredResponse(current.issues)) {
            throw new Error('열린 필수 수정 요청에 새 결과나 파일을 연결한 후 검토를 요청하세요.')
          }
          const material = expectedMaterial(current.activity.events)
          if (material.result_event_id !== input.expected_material.result_event_id ||
            material.attachment_event_id !== input.expected_material.attachment_event_id ||
            (reviewEvents(current.activity.events)[0]?.id ?? null) !== selectedTarget?.headId) {
            throw new Error('검토할 결과가 바뀌었어요. 최신 활동을 확인하세요.')
          }
          if (!link && !material.result_event_id && !material.attachment_event_id) {
            throw new Error('검토할 결과를 등록하거나, 팀에 파일을 올리거나, 링크를 입력해 주세요.')
          }
        }
        const posted = await postActivity(p, w, input)
        draftStore.finish(token, true)
        return posted
      })
      if (saved && action === 'request' && mounted.current) {
        setMode(undefined)
        setRequestTarget(undefined)
        restore()
      }
    } finally {
      draftStore.finish(token, false)
    }
  }

  const request = snapshot?.request
  const material = describeMaterial(data?.events, waiting, request)
  const { activity, latestUpload, currentAttachment, fileNumber, file, result, link: resultLink } = material
  const owners = (work.assignee_ids ?? []).filter(id => projectMembers(project).some(person => person.id === id))
    .map(id => ({ id, label: memberLabel(project, id) }))
  const counts = data ? detailCounts(activity, issues ?? []) : {
    material: task.attachment_count ?? 0, review: 0, comments: task.comment_count ?? 0,
  }
  const ownFixes = (issues ?? []).filter(issue => submitWork && issue.required !== false && issue.owner_id === memberId &&
    owners.some(owner => owner.id === memberId) && issue.status !== 'resolved')
  const ownOpen = ownFixes.find(issue => issue.status === 'open')
  const resolve = issues?.find(issue => issue.required !== false && issue.status === 'responded' && memberId &&
    work.reviewer_id === memberId && (issue.reviewer_id === memberId || issue.owner_id !== memberId))
  const flow = ownFixes.find(issue => issue.id === flowId) ?? ownOpen ?? ownFixes[0]
  const issueError = latest?.issueError ?? ''
  const canComplete = remaining === 0 && !waiting && !changes && !reviewerDeparted
  const currentNext = nextTaskAction({ ready: phase === 'ready', complete: freshTask.status === '완료', collaborator, waiting,
    decide, approved: work.review_status === 'approved', remaining, openRequired, ownRequired: Boolean(ownOpen),
    canResolve: Boolean(resolve), hasMaterial: Boolean(file || result || resultLink), hasReviewer: Boolean(reviewers.length) })

  function startFlow(issue: Issue) { setFlowId(issue.id); reveal('review', cardId(issue)) }
  function showIssues() { reveal('review', id('issues')) }
  function reply() { reveal('comments', id('comment')) }
  function openComposer(kind: 'result' | 'request', place: DetailTab = kind === 'result' ? 'material' : 'review') {
    if (kind === 'request' && !requestTarget) setRequestTarget(drafts.request.target ?? newestTarget)
    setMode(kind)
    reveal(place, id(kind + '-form'))
  }
  function followNext() {
    switch (currentNext) {
      case 'publish': reveal('material', id('publish')); break
      case 'request': openComposer('request'); break
      case 'decide': reveal('review', id('decision')); break
      case 'revision': if (ownOpen) startFlow(ownOpen); break
      case 'resolve': if (resolve) reveal('review', cardId(resolve)); break
      case 'complete': {
        const restore = rememberFocus(id('title'))
        void complete?.(freshTask, blocked, () => refresh(true))?.then(saved => { if (saved) restore() })
        break
      }
    }
  }
  const alert = (surface: Surface) => writeErrors[surface] && <p role="alert">{writeErrors[surface]}</p>
  const guidedUpload = tab === 'review' && flow?.status === 'open'
  function useLatestTarget() {
    if (!newestTarget || blocked) return
    setRequestTarget(newestTarget)
    draftStore.edit(draftKey, 'request', { target: newestTarget })
    writeError('request')
    setTarget({ id: id('request-form') })
  }
  function editComposer(kind: 'request' | 'result', fields: { url?: string; body?: string; reviewer?: string }) {
    draftStore.edit(draftKey, kind, kind === 'request' ? { ...fields, target: selectedTarget } : fields)
  }
  function selectFile(file: File) {
    if (mutation.current) return
    const draft = stageAttachment(file)
    setFileDraft(draft.file)
    setFileError(draft.error)
    setPublished('')
    requestAnimationFrame(() => {
      const cue = uploadCue.current
      if (cue && (document.activeElement === fileButton.current || document.activeElement === document.body)) {
        cue.focus({ preventScroll: true })
        cue.scrollIntoView({ block: 'center' })
      }
    })
  }

  const busy = pending || saving
  const composerProps = (kind: ComposeKind) => ({
    busy, blocked: blocked || kind === 'request' && (openRequired !== 0 || targetStale),
    sending: operation?.kind === kind, feedback: alert(kind), onSend: () => void send(kind),
  })
  const composer = (kind: 'request' | 'result') => mode === kind && <ResultComposer {...composerProps(kind)}
    id={id(kind + '-form')} kind={kind} draft={drafts[kind]} linkField={linkField} onEdit={fields => editComposer(kind, fields)}>
    {kind === 'request' && <RequestFields {...{ project, reviewers, busy, issueError, openRequired, showIssues }}
      reviewer={drafts.request.reviewer} onSelect={reviewer => editComposer('request', { reviewer })} retry={() => void refresh()}>
      <RequestTarget {...{ material, selectedTarget, newestTarget, targetStale, blocked }} hasFileDraft={Boolean(fileDraft)}
        showMaterial={() => reveal('material', id('publish'))} onUseLatest={useLatestTarget} />
    </RequestFields>}
  </ResultComposer>
  const upload = (place: 'material' | 'review') => <TaskUpload busy={busy} blocked={blocked}
    controls={{ filePicker, fileButton, uploadCue, linkField }}
    selection={{ file: fileDraft, error: fileError, selectFile, cancel: () => { setFileDraft(undefined); setFileError('') } }}
    publication={{ publish, publishing, published, statusId: id('upload-result'), feedback: alert('attachment') }}
    expanded={mode === 'result'} openResult={() => openComposer('result', place)}>
    {composer('result')}
  </TaskUpload>
  const requestTools = submitWork && <div className="tp-result-tools" aria-label="검토 요청 작성">
    <button type="button" id={id('rereview')} aria-expanded={mode === 'request'} disabled={busy}
      onClick={() => mode === 'request' ? setMode(undefined) : openComposer('request')}>{requestLabel}</button>
    {composer('request')}
  </div>
  const panel = (key: DetailTab, content: ReactNode) => <div className="tp-task-tabpanel" role="tabpanel" id={id(key)}
    aria-labelledby={id('tab-' + key)} hidden={tab !== key} tabIndex={0}>{content}</div>
  if (accessDenied) return <section aria-label="활동 기록"><p role="alert">{error}</p><button onClick={() => void refresh()}>다시 확인</button></section>
  return <section className="st-activity tp-task-activity" aria-label="할 일 상세">
    {header?.(freshTask, waiting, id('title'))}
    {currentNext && <NextTaskAction action={currentNext} blocked={blocked} onAction={followNext} />}
    {phase === 'failed' ? <p role="alert">활동을 불러오지 못했어요. <button onClick={() => void refresh()}>다시 시도</button></p>
      : phase === 'loading' && <p role="status">활동을 불러오는 중…</p>}
    {children}
    <div className="tp-detail-workspace">
      <div className="tp-detail-main">
        <TaskActivityTabs {...{ tab, setTab, counts, id }} />
        {panel('overview', <>
          {overview?.(freshTask, blocked)}
          {coordination?.(freshTask, summary)}
          {waiting && <p className="st-info">{memberLabel(project, work.reviewer_id ?? '')}님이 결과를 검토하고 있어요.</p>}
          {data && <section aria-label="변경 기록"><h3>변경 기록</h3>
            <ChangeHistory {...{ project, task, currentAttachment }} events={data.events} />
          </section>}
        </>)}
        {panel('material', <TaskMaterial {...{ material, collaborator }} id={id('publish')} projectId={p} taskId={w}
          active={tab === 'material'} count={counts.material}
          complete={freshTask.status === '완료'} showReview={() => reveal('review', id('decision'))}>
          {submitWork && !guidedUpload && upload('material')}
        </TaskMaterial>)}
        {panel('review', <>
          <div id={id('decision')} tabIndex={-1}>
            {waiting ? <TaskReviewPanel projectId={p} taskId={w}
              {...{ snapshot, phase, decide, blocked, decisionFailed, collaborator, remaining, fileNumber }} feedback={writeErrors.review}
              requester={request ? memberLabel(project, request.actor_id) : '요청자'} reviewer={work.reviewer_id ? memberLabel(project, work.reviewer_id) : '검토자'}
              form={{ events: request && data ? revisionSources(data.events, request) : [], owners, head: lastMaterial?.id ?? '' }}
              draft={changeDraft} setDraft={setChangeDraft}
              showIssues={showIssues} reply={reply} onDecision={decideReview} retry={() => void refresh()} />
              : <h3>{work.review_status === 'approved' ? '검토 완료' : '수정과 검토'}</h3>}
          </div>
          {reviewerDeparted && <p className="st-info" role="status">현재 검토자가 팀에 없어요. 담당자나 작성자가 다른 팀원에게 검토를 부탁할 수 있어요.</p>}
          {changes && data && <p className="st-info">{previousChange ? <>{memberLabel(project, previousChange.actor_id)}님이 수정을 요청했어요.
            {previousChange.body && <SmartText text={previousChange.body} />}</> : '새 결과 또는 변경 사항을 다시 검토받아야 해요.'}</p>}
          {data && <div className="tp-issue-list" id={id('issues')} tabIndex={-1}>
            {alert('issues')}
            <RevisionPanel {...{ project, memberId, issues, cardId }} task={work} workId={w} events={data.events}
              loadError={issueError} blocked={blocked} waiting={waiting} retry={() => void refresh()} onChange={async (issue, change) => {
                const restore = rememberFocus(change.action === 'respond' && issue.required !== false ? id('rereview') : cardId(issue), cardId(issue))
                const saved = await changeIssue(issue, change)
                if (saved && change.action === 'respond' && issue.required !== false) setFlowId(issue.id)
                if (saved) restore()
                return saved
              }}
              flowId={flow?.id} upload={guidedUpload ? upload('review') : undefined} rereview={requestTools} startFlow={startFlow} />
          </div>}
          {flow?.status !== 'responded' && requestTools}
          {waiting && !decide && <p className="tp-muted">지정된 검토자만 승인하거나 수정을 요청할 수 있어요.</p>}
        </>)}
        {panel('comments', <section className="tp-comments" aria-label="댓글">
          <h3>댓글</h3>
          <CommentComposer {...composerProps('comment')} id={id('comment')} comment={comment} body={drafts.comment.body}
            onEdit={body => draftStore.edit(draftKey, 'comment', { body })} />
          {data && <ActivityFeed project={project} events={data.events} />}
        </section>)}
      </div>
      <aside className="tp-task-summary" aria-label="할 일 요약">
        <h3 className="tp-summary-title">작업 요약</h3>
        {stage?.(freshTask, blocked, () => refresh(true), canComplete)}
        {data && <section aria-label="체크리스트">
          <h3>체크리스트 <small>{data.checklist.filter(item => item.done).length} / {data.checklist.length}</small></h3>
          <Checklist {...{ project, task, blocked }} items={data.checklist} editable={submitWork} key={submitWork ? 'editable' : 'readonly'}
            error={writeErrors.checklist} clearError={() => writeError('checklist')}
            mutate={operation => perform('checklist', current => {
              requireEditable(current)
              if (JSON.stringify(current.activity.checklist) !== JSON.stringify(data.checklist)) {
                throw new Error('체크리스트가 바뀌었어요. 최신 항목을 확인하세요.')
              }
              return operation()
            })} />
        </section>}
        {coordination && <div ref={setSummary} />}
        <TaskSubmissionSummary project={project} workId={w} filename={latestUpload?.filename}
          hasFile={Boolean(latestUpload)} ready={Boolean(data)} showFile={() => reveal('material', id('publish'))} />
      </aside>
    </div>
  </section>
}