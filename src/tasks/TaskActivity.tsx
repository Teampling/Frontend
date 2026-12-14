import { useEffect, useRef, useState, type ReactNode } from 'react'
import { getActivity, postActivity, uploadAttachment, type Activity, type ActivityInput } from '../api/work'
import type { Project, Task } from '../data'
import { projectMembers } from '../shared/project'
import { RevisionPanel } from '../revisions/RevisionPanel'
import { ActivityFeed } from './ActivityFeed'
import { memberLabel } from './model'
import { needsReview } from './taskList'
import { attachmentAccept, attachmentError, attachmentHelp } from './taskAttachments'
import { reviewSnapshot, reviewUrl } from './taskReview'
import { TaskReviewPanel } from './TaskReviewPanel'
import { taskActivityCss } from './taskMobileStyles'

type Props = {
  project: Project; task: Task; memberId: string; collaborator: boolean; pending: boolean
  children?: ReactNode
  refresh: () => Promise<void>
  update: (request: () => Promise<unknown>) => Promise<boolean>
}
type Kind = ActivityInput['kind']

export function TaskActivity({ project, task, memberId, collaborator, pending, update, refresh, children }: Props) {
  const [data, setData] = useState<Activity>()
  const [phase, setPhase] = useState<'loading' | 'ready' | 'failed'>('loading')
  const [revision, setRevision] = useState(0)
  const [mode, setMode] = useState<'comment' | 'result' | 'request'>('comment')
  const [body, setBody] = useState('')
  const [url, setUrl] = useState('')
  const [reviewer, setReviewer] = useState('')
  const [error, setError] = useState('')
  const [decisionFailed, setDecisionFailed] = useState(false)
  const [fileDraft, setFileDraft] = useState<File>()
  const [fileError, setFileError] = useState('')
  const mutation = useRef(false)
  const linkField = useRef<HTMLInputElement>(null)
  const linkFocus = useRef(false)
  const filePicker = useRef<HTMLInputElement>(null)
  const message = useRef<HTMLTextAreaElement>(null)
  const waiting = task.review_status === 'requested'
  const changes = task.review_status === 'changes'
  const snapshot = waiting && data ? reviewSnapshot(data) : undefined
  const decide = Boolean(memberId && needsReview(task, memberId) &&
    (!snapshot || snapshot.request.reviewer_id === memberId))
  const submitWork = collaborator && !waiting && task.status !== '완료'
  const reviewers = projectMembers(project).filter(m => m.id !== memberId)
  const requestLabel = changes ? '다시 검토 요청' : '검토 요청'
  const kind = submitWork ? mode : 'comment'
  const blocked = pending || phase !== 'ready'
  const p = project.id, w = task.id
  useEffect(() => {
    if (pending) return
    let active = true
    setPhase('loading')
    getActivity(p, w).then(value => {
      if (!active) return
      setData(value)
      setPhase('ready')
    }, () => { if (active) setPhase('failed') })
    return () => { active = false }
  }, [p, w, pending, revision, task.review_status, task.comment_count, task.attachment_count, task.checklist_done, task.checklist_total, task.status])
  function retry() { setPhase('loading'); setRevision(n => n + 1) }
  useEffect(() => {
    if (kind === 'result' && linkFocus.current) {
      linkFocus.current = false
      linkField.current?.focus()
    }
  }, [kind])
  async function mutate(request: () => Promise<unknown>) {
    if (blocked || mutation.current) return false
    mutation.current = true
    setError('')
    try {
      if (!await update(request)) return false
      retry()
      return true
    } finally {
      mutation.current = false
    }
  }
  async function decideReview(action: 'approve' | 'changes', requestId: string, reason: string) {
    if (blocked || mutation.current || decisionFailed || !decide || requestId !== data?.review_request_id ||
      snapshot?.request.id !== requestId) return
    if (!await mutate(() => postActivity(p, w, { kind: action, body: reason, review_request_id: requestId }))) {
      setDecisionFailed(true)
    }
  }
  async function upload(file: File) {
    const complaint = attachmentError(file)
    setFileError(complaint)
    if (complaint) { setFileDraft(undefined); return }
    if (blocked || mutation.current) return
    setFileDraft(file)
    if (await mutate(() => uploadAttachment(p, w, file))) setFileDraft(undefined)
    else setFileError('파일을 첨부하지 못했어요. 같은 파일로 다시 시도하거나 결과 링크를 등록하세요.')
  }
  function enterLink() {
    if (kind === 'result') linkField.current?.focus()
    else { linkFocus.current = true; setMode('result') }
  }
  async function send(action: Exclude<Kind, 'approve' | 'changes'>) {
    const text = body.trim()
    if (!text && !(action === 'result' && url.trim())) {
      setError('내용을 입력해 주세요.')
      message.current?.focus()
      return
    }
    const input: ActivityInput = { kind: action, body: text }
    if (action === 'request') {
      if (!reviewer) return setError('검토자를 선택해 주세요.')
      if (!url.trim() && !data?.events.some(event => event.kind === 'result' || event.kind === 'attachment')) {
        return setError('먼저 검토할 결과를 등록하거나, 파일을 첨부하거나, 링크를 입력해 주세요.')
      }
      input.reviewer_id = reviewer
    }
    if ((action === 'result' || action === 'request') && url.trim()) {
      const link = reviewUrl(url.trim())
      if (!link) return setError('http 또는 https 주소를 입력해 주세요.')
      input.url = link
    }
    if (await mutate(() => postActivity(p, w, input))) {
      setMode('comment')
      setBody('')
      setUrl('')
      setReviewer('')
    }
  }
  return <section className="st-activity" aria-label="활동 기록">
    <style>{taskActivityCss}</style>
    {waiting && <TaskReviewPanel key={snapshot?.request.id} title={task.title} projectId={p} taskId={w}
      {...{ snapshot, phase, decide, blocked, decisionFailed }} onDecision={decideReview} retry={async () => {
        setPhase('loading')
        await refresh()
        setDecisionFailed(false)
        retry()
      }} />}
    {children}
    {changes && <p className="st-info">보완 요청 · 결과를 수정한 후 다시 검토를 요청하세요.</p>}
    {task.review_status === 'approved' && <p className="st-info" role="status">검토 완료 · 승인됨</p>}
    {!waiting && (phase === 'failed' ? <p role="alert">활동을 불러오지 못했어요. <button onClick={retry}>다시 시도</button></p>
      : phase === 'loading' && <p role="status">활동을 불러오는 중…</p>)}
    {data && <RevisionPanel project={project} task={task} memberId={memberId} events={data.events} />}
    {data && (waiting ? <details className="tp-past-activity"><summary>이전 활동과 체크리스트</summary>
      <ActivityFeed {...{ data, project, task, blocked, mutate }} editable={false} author={task.author_id === memberId} />
    </details> : <ActivityFeed {...{ data, project, task, blocked, mutate }} editable={submitWork} author={task.author_id === memberId} />)}
    <form className="st-compose" onSubmit={e => { e.preventDefault(); void send(kind) }}>
      {submitWork && <div className="st-line">{(['comment', 'result', 'request'] as const).map(value =>
        <button key={value} type="button" aria-pressed={kind === value} disabled={pending} onClick={() => {
          setMode(value); setError(''); message.current?.focus()
        }}>{value === 'comment' ? '댓글' : value === 'result' ? '결과 등록' : requestLabel}</button>)}</div>}
      {kind === 'request' && <select aria-label="검토자" required disabled={pending} value={reviewer} onChange={e => setReviewer(e.target.value)}>
        <option value="">{reviewers.length ? '검토자 선택' : '검토할 다른 팀원이 없어요.'}</option>
        {reviewers.map(({ id }) => <option key={id} value={id}>{memberLabel(project, id)}</option>)}
      </select>}
      {kind !== 'comment' && <input ref={linkField} type="url" aria-label="결과 링크" placeholder="결과 링크 (https://…)" disabled={pending} value={url} onChange={e => setUrl(e.target.value)} />}
      <textarea maxLength={4000} ref={message} rows={2} disabled={pending} value={body} aria-label="활동 내용" onChange={e => setBody(e.target.value)}
        placeholder={kind === 'request' ? '검토할 부분을 알려 주세요.' : kind === 'result' ? '결과 설명' : '댓글 남기기'} />
      {error && <p role="alert">{error}</p>}
      <div className="st-line">
        {submitWork && <div className="tp-upload">
          <small>{attachmentHelp}</small>
          <small>PPTX·HWPX는 PDF로 저장하거나 결과 링크를 사용하세요.</small>
          <input hidden type="file" ref={filePicker} accept={attachmentAccept} aria-label="이미지 또는 PDF 첨부"
            onChange={e => {
              const file = e.target.files?.[0]
              e.target.value = ''
              if (file) void upload(file)
            }} />
          {fileError && <p role="alert">{fileError}</p>}
          <div className="st-line">
            <button type="button" disabled={blocked} onClick={() => filePicker.current?.click()}>파일 첨부</button>
            {fileDraft && fileError && <button type="button" disabled={blocked} onClick={() => void upload(fileDraft)}>첨부 다시 시도</button>}
            {fileError && <button type="button" disabled={pending} onClick={enterLink}>결과 링크 입력</button>}
          </div>
          {fileDraft && <small>{fileDraft.name}</small>}
        </div>}
        <button className={decide ? '' : 'st-primary'} disabled={blocked} type="submit">{kind === 'comment' ? '댓글 남기기' : kind === 'request' ? requestLabel : '결과 등록'}</button>
      </div>
    </form>
  </section>
}
