import { useEffect, useEffectEvent, useRef, useState, useSyncExternalStore, type ReactNode } from 'react'
import { apiErrorMessage, apiRequest, isAccessFailure, sessionTokens, subscribeSession } from '../api/client'
import { getActivity, postActivity, uploadAttachment, type Activity, type ActivityInput } from '../api/work'
import type { Project, Task } from '../data'
import { revisionApi, type Issue, type IssueUpdate, type NewIssue } from '../revisions/api'
import type { ChangeDraft } from '../revisions/RevisionForms'
import { RevisionPanel } from '../revisions/RevisionPanel'
import { awaitingRequiredResponse, requiredRemaining, revisionSources, reviewEvents } from '../revisions/revisionEvents'
import { projectMembers } from '../shared/project'
import { observeVisibleRefresh } from '../submission/freshness'
import { ActivityFeed } from './ActivityFeed'
import { memberLabel } from './model'
import { attachmentAccept, attachmentHelp, publishAttachmentDraft, stageAttachment } from './taskAttachments'
import { createActivityDraftStore, currentChange, expectedMaterial, orderedActivity, reviewSnapshot, reviewUrl, waitingForActiveReviewer, type ComposeKind } from './taskReview'
import { TaskReviewPanel } from './TaskReviewPanel'
import { taskActivityCss } from './taskMobileStyles'

type Props = {
  project: Project; task: Task; memberId: string; pending: boolean; children?: ReactNode
  metadata?: (current: Task, waiting: boolean) => ReactNode
  update: (request: () => Promise<unknown>) => Promise<boolean>
}
type Work = Pick<Task, 'title' | 'assignee_ids' | 'author_id' | 'review_status' | 'reviewer_id'> & { state: 'planned' | 'doing' | 'done' }
type Latest = { work: Work; activity: Activity; issues?: Issue[]; issueError: string }
const workStatus = { planned: '할 일', doing: '진행 중', done: '완료' } as const
const draftStore = createActivityDraftStore()
subscribeSession(() => { if (!sessionTokens()) draftStore.clear() })

function contributor(work: Pick<Work, 'author_id' | 'assignee_ids'>, memberId: string) {
  return Boolean(memberId && (work.author_id === memberId || work.assignee_ids?.includes(memberId)))
}

export function TaskActivity({ project, task, memberId, pending, update, metadata, children }: Props) {
  const [latest, setLatest] = useState<Latest>()
  const [phase, setPhase] = useState<'loading' | 'ready' | 'failed'>('loading')
  const [accessDenied, setAccessDenied] = useState(false)
  const [mode, setMode] = useState<ComposeKind>('comment')
  const draftKey = JSON.stringify([memberId, project.id, task.id])
  const { drafts, operation } = useSyncExternalStore(draftStore.subscribe, () => draftStore.get(draftKey), draftStore.empty)
  const hadSend = useRef(Boolean(operation))
  const [changeDraft, setChangeDraft] = useState<ChangeDraft>()
  const [error, setError] = useState('')
  const [decisionFailed, setDecisionFailed] = useState(false)
  const [fileDraft, setFileDraft] = useState<File>()
  const [fileError, setFileError] = useState('')
  const [publishing, setPublishing] = useState(false)
  const reading = useRef<AbortController | null>(null)
  const mutation = useRef(false)
  const mounted = useRef(false)
  const filePicker = useRef<HTMLInputElement>(null)
  const fileButton = useRef<HTMLButtonElement>(null)
  const issueList = useRef<HTMLDivElement>(null)
  const message = useRef<HTMLTextAreaElement>(null)
  const linkField = useRef<HTMLInputElement>(null)
  const uploadResult = useRef<HTMLParagraphElement>(null)
  const [published, setPublished] = useState('')
  const [saving, setSaving] = useState(false)
  const p = project.id, w = task.id, revisions = revisionApi(p, w)
  const work = latest?.work ?? task
  const freshTask: Task = latest ? { ...task, title: work.title, assignee_ids: work.assignee_ids,
    author_id: work.author_id, review_status: work.review_status, reviewer_id: work.reviewer_id,
    status: workStatus[latest.work.state] } : task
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
  const kind = submitWork ? mode : 'comment'
  const draft = drafts[kind]
  const blocked = pending || saving || Boolean(operation) || phase !== 'ready'
  const openRequired = issues && awaitingRequiredResponse(issues)
  const remaining = issues && requiredRemaining(issues)
  const previousChange = changes && data ? currentChange(data.events) : undefined
  const lastMaterial = data && reviewEvents(data.events)[0]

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
      setFileDraft(undefined)
      setFileError('')
      setPublished('')
    }
  }

  const refreshVisible = useEffectEvent(() => { void refresh() })
  async function refresh() {
    if (!mounted.current || mutation.current || reading.current) return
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
  useEffect(() => { refreshVisible() }, [task.review_status, task.attachment_count, task.comment_count, task.status, task.author_id])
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

  async function perform(operation: (current: Latest, signal: AbortSignal) => Promise<unknown>) {
    if (pending || mutation.current || accessDenied || !memberId) return false
    mutation.current = true
    reading.current?.abort()
    const controller = new AbortController()
    reading.current = controller
    setSaving(true)
    setError('')
    let saved = false
    try {
      const next = await read(controller.signal)
      if (controller.signal.aborted) return false
      accept(next)
      saved = await update(() => operation(next, controller.signal))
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
    const saved = await perform((current, signal) => {
      if (current.activity.review_request_id !== requestId || current.work.review_status !== 'requested' ||
        current.work.reviewer_id !== memberId) throw new Error('검토 요청이 바뀌었어요. 최신 요청을 확인하세요.')
      if (action === 'approve' && (!current.issues || requiredRemaining(current.issues))) {
        throw new Error('남은 필수 수정을 해결한 후 승인할 수 있어요.')
      }
      if (action === 'changes' && reviewEvents(current.activity.events)[0]?.id !== (issue?.expected_head_id ?? lastMaterial?.id)) {
        throw new Error('검토할 버전이 바뀌었어요. 최신 결과를 확인하세요.')
      }
      if (issue) return revisions.create(issue, signal)
      return postActivity(p, w, { kind: action, body: reason, review_request_id: requestId })
    })
    if (mounted.current && !saved) setDecisionFailed(true)
    return saved
  }

  async function changeIssue(issue: Issue, change: IssueUpdate) {
    return perform((current, signal) => {
      if (!current.issues?.some(item => item.id === issue.id && item.revision === change.revision)) {
        throw new Error('수정 항목이 바뀌었어요. 최신 내용을 확인하세요.')
      }
      return revisions.update(issue.id, change, signal)
    })
  }

  async function publish() {
    if (blocked || mutation.current || !fileDraft) return
    setPublishing(true)
    setFileError('')
    if (await publishAttachmentDraft(fileDraft, file => perform(current => {
      requireEditable(current)
      return uploadAttachment(p, w, file)
    }))) {
      setFileDraft(undefined)
      setPublished(`${fileDraft.name} 파일을 팀에 올렸어요.`)
      requestAnimationFrame(() => { if (document.activeElement === document.body) uploadResult.current?.focus() })
    }
    setPublishing(false)
  }

  async function send(action: ComposeKind) {
    if (blocked || mutation.current) return
    const text = draft.body.trim()
    const url = action === 'comment' ? '' : draft.url.trim()
    const link = url ? reviewUrl(url) : undefined
    if (!text && !url) { setError('내용 또는 결과 링크를 입력해 주세요.'); message.current?.focus(); return }
    if (url && !link) return setError('http 또는 https 주소를 입력해 주세요.')
    if (action === 'request' && !reviewers.some(person => person.id === draft.reviewer)) return setError('검토자를 선택해 주세요.')
    const fields = { body: text, ...(link && { url: link }) }
    const input: ActivityInput = action === 'request'
      ? { ...fields, kind: action, reviewer_id: draft.reviewer, expected_material: expectedMaterial(data?.events ?? []) }
      : { ...fields, kind: action }
    const token = draftStore.begin(draftKey, action, draft)
    if (!token) return
    try {
      await perform(async current => {
        if (action !== 'comment') requireEditable(current)
        if (input.kind === 'request') {
          if (!current.issues || awaitingRequiredResponse(current.issues)) {
            throw new Error('열린 필수 수정에 새 결과나 파일을 연결한 후 검토를 요청하세요.')
          }
          const material = expectedMaterial(current.activity.events)
          if (material.result_event_id !== input.expected_material.result_event_id ||
            material.attachment_event_id !== input.expected_material.attachment_event_id ||
            reviewEvents(current.activity.events)[0]?.id !== lastMaterial?.id) {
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
    } finally {
      draftStore.finish(token, false)
    }
  }

  function showIssues() {
    issueList.current?.focus()
    issueList.current?.scrollIntoView({ block: 'start' })
  }

  const request = snapshot?.request
  const files = data ? orderedActivity(data.events).filter(event => event.kind === 'attachment') : []
  const fileNumber = request?.attachment_id ? files.findIndex(event => event.attachment_id === request.attachment_id) + 1 : undefined
  const owners = (work.assignee_ids ?? []).filter(id => projectMembers(project).some(person => person.id === id))
    .map(id => ({ id, label: memberLabel(project, id) }))
  if (accessDenied) return <section aria-label="활동 기록"><p role="alert">{error}</p><button onClick={() => void refresh()}>다시 확인</button></section>
  return <section className="st-activity" aria-label="활동 기록">
    <style>{taskActivityCss}</style>
    {waiting && <TaskReviewPanel title={work.title} projectId={p} taskId={w}
      {...{ snapshot, phase, decide, blocked, decisionFailed, collaborator, remaining, fileNumber }}
      requester={request ? memberLabel(project, request.actor_id) : '요청자'} reviewer={work.reviewer_id ? memberLabel(project, work.reviewer_id) : '검토자'}
      form={{ events: request && data ? revisionSources(data.events, request) : [], owners, head: lastMaterial?.id ?? '' }}
      draft={changeDraft} setDraft={setChangeDraft}
      showIssues={showIssues} reply={() => message.current?.focus()} onDecision={decideReview} retry={() => void refresh()} />}
    {metadata?.(freshTask, waiting)}{children}
    {reviewerDeparted && <p className="st-info" role="status">현재 검토자가 팀에 없어요. 담당자가 다른 팀원에게 확인을 부탁할 수 있어요.</p>}
    {changes && data && <p className="st-info">{previousChange ? `${memberLabel(project, previousChange.actor_id)}님이 수정을 요청했어요.` : '새 결과 또는 변경 사항을 다시 검토받아야 해요.'}</p>}
    {work.review_status === 'approved' && <p className="st-info" role="status">검토 완료 · 승인됨</p>}
    {!waiting && (phase === 'failed' ? <p role="alert">활동을 불러오지 못했어요. <button onClick={() => void refresh()}>다시 시도</button></p>
      : phase === 'loading' && <p role="status">활동을 불러오는 중…</p>)}
    {data && (lastMaterial || issues?.length || latest?.issueError) && <div ref={issueList} tabIndex={-1}>
      <RevisionPanel project={project} task={work} workId={w} memberId={memberId} events={data.events}
        issues={issues} loadError={latest?.issueError ?? ''} blocked={blocked} waiting={waiting} retry={() => void refresh()} onChange={changeIssue} />
    </div>}
    {data && <details className="tp-past-activity" open={!waiting}>
      <summary>{waiting ? '이전 활동과 체크리스트' : '활동과 체크리스트'}</summary>
      <ActivityFeed {...{ data, project, task, blocked }} editable={submitWork} author={work.author_id === memberId}
        mutate={operation => perform(current => {
          requireEditable(current)
          if (JSON.stringify(current.activity.checklist) !== JSON.stringify(data.checklist)) {
            throw new Error('체크리스트가 바뀌었어요. 최신 항목을 확인하세요.')
          }
          return operation()
        })} />
    </details>}
    <form className="st-compose" onSubmit={e => { e.preventDefault(); void send(kind) }}>
      {submitWork && <div className="st-line">{(['comment', 'result', 'request'] as const).map(value =>
        <button key={value} type="button" aria-pressed={kind === value} disabled={pending || saving} onClick={() => {
          setMode(value); setError(''); message.current?.focus()
        }}>{value === 'comment' ? '댓글' : value === 'result' ? '결과 등록' : requestLabel}</button>)}</div>}
      {kind === 'request' && <>
        <select aria-label="검토자" required disabled={pending || saving} value={draft.reviewer}
          onChange={e => draftStore.edit(draftKey, kind, { reviewer: e.target.value })}>
          <option value="">{reviewers.length ? '검토자 선택' : '검토할 다른 팀원이 없어요.'}</option>
          {reviewers.map(({ id }) => <option key={id} value={id}>{memberLabel(project, id)}</option>)}
        </select>
        {openRequired == null ? <small>필수 수정 상태를 확인해야 검토를 요청할 수 있어요.</small> : openRequired > 0 &&
          <button type="button" onClick={showIssues}>필수 수정 {openRequired}개에 결과 연결하기</button>}
        {files.length > 0 && <small>팀에 올린 최신 파일도 함께 검토해요 · {files.at(-1)?.filename ?? '업로드된 파일'}</small>}
        {fileDraft && <small>선택만 한 파일은 검토 대상이 아니에요.</small>}
      </>}
      {kind !== 'comment' && <input ref={linkField} type="url" aria-label="결과 링크" placeholder="결과 링크 (https://…)"
        disabled={pending || saving} value={draft.url} onChange={e => draftStore.edit(draftKey, kind, { url: e.target.value })} />}
      <textarea maxLength={4000} ref={message} rows={2} disabled={pending || saving} value={draft.body} aria-label="활동 내용"
        onChange={e => draftStore.edit(draftKey, kind, { body: e.target.value })}
        placeholder={kind === 'request' ? '검토할 부분을 알려 주세요.' : kind === 'result' ? '결과 설명' : '댓글 남기기'} />
      {error && <p role="alert">{error}</p>}
      {operation && <small role="status">이전 내용을 보내는 중이에요.</small>}
      <button className={decide ? '' : 'st-primary'} disabled={blocked || kind === 'request' && openRequired !== 0} type="submit">
        {kind === 'comment' ? '댓글 남기기' : kind === 'request' ? requestLabel : '결과 등록'}
      </button>
    </form>
    {submitWork && <section className="tp-upload" aria-label="팀 파일 올리기">
      <input hidden type="file" ref={filePicker} accept={attachmentAccept} aria-label="팀에 올릴 이미지 또는 PDF 선택" onChange={e => {
        const file = e.target.files?.[0]
        e.target.value = ''
        if (!file || mutation.current) return
        const draft = stageAttachment(file)
        setFileDraft(draft.file)
        setFileError(draft.error)
        setPublished('')
      }} />
      <button ref={fileButton} type="button" disabled={blocked} onClick={() => filePicker.current?.click()}>팀에 올릴 파일 선택</button>
      <small>댓글·결과·검토 요청에 붙는 파일이 아니에요. 올리면 팀 활동에 바로 공개돼요.</small>
      {fileDraft && <div className="st-line">
        <small>{fileDraft.name} · 아직 팀에 공개되지 않았어요.</small>
        <button type="button" disabled={blocked} onClick={() => void publish()}>{publishing ? '올리는 중…' : '이 파일을 팀에 올리기'}</button>
        <button type="button" disabled={pending || saving} onClick={() => { setFileDraft(undefined); setFileError(''); fileButton.current?.focus() }}>파일 선택 취소</button>
      </div>}
      {fileError && <><p role="alert">{fileError}</p><button type="button" disabled={pending || saving} onClick={() => {
        setMode('result')
        requestAnimationFrame(() => linkField.current?.focus())
      }}>결과 링크 입력</button></>}
      <details><summary>올릴 수 있는 파일 형식</summary><small>{attachmentHelp}. PPTX·HWPX는 PDF로 저장하거나 결과 링크를 사용하세요.</small></details>
      {published && <p role="status" tabIndex={-1} ref={uploadResult}>{published}</p>}
    </section>}
  </section>
}
