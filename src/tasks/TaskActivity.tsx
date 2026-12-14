import { useEffect, useRef, useState } from 'react'
import { getActivity, postActivity, uploadAttachment, type Activity, type ActivityInput } from '../api/work'
import type { Project, Task } from '../data'
import { projectMembers } from '../shared/project'
import { ActivityFeed } from './ActivityFeed'
import { memberLabel } from './model'
import { needsReview } from './taskList'

type Props = {
  project: Project; task: Task; memberId: string; collaborator: boolean; pending: boolean
  update: (request: () => Promise<unknown>) => Promise<boolean>
}
type Kind = ActivityInput['kind']

export function TaskActivity({ project, task, memberId, collaborator, pending, update }: Props) {
  const [data, setData] = useState<Activity>()
  const [phase, setPhase] = useState<'loading' | 'ready' | 'failed'>('loading')
  const [revision, setRevision] = useState(0)
  const [mode, setMode] = useState<'comment' | 'result' | 'request'>('comment')
  const [body, setBody] = useState('')
  const [url, setUrl] = useState('')
  const [reviewer, setReviewer] = useState('')
  const [error, setError] = useState('')
  const [decisionFailed, setDecisionFailed] = useState(false)
  const filePicker = useRef<HTMLInputElement>(null)
  const message = useRef<HTMLTextAreaElement>(null)
  const waiting = task.review_status === 'requested'
  const changes = task.review_status === 'changes'
  const decide = needsReview(task, memberId)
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
  async function mutate(request: () => Promise<unknown>) {
    if (blocked) return false
    setError('')
    if (!await update(request)) return false
    retry()
    return true
  }
  async function send(action: Kind) {
    const text = body.trim()
    if (!text && action !== 'approve' && !(action === 'result' && url.trim())) {
      setError(action === 'changes' ? '보완할 내용을 적어 주세요.' : '내용을 입력해 주세요.')
      message.current?.focus()
      return
    }
    const isDecision = action === 'approve' || action === 'changes'
    let input: ActivityInput
    if (isDecision) {
      if (blocked || decisionFailed || !decide || !data?.review_request_id) return
      input = { kind: action, body: text, review_request_id: data.review_request_id }
    } else {
      input = { kind: action, body: text }
    }
    if (action === 'request') {
      if (!reviewer) return setError('검토자를 선택해 주세요.')
      if (!url.trim() && !data?.events.some(event => event.kind === 'result' || event.kind === 'attachment')) {
        return setError('먼저 검토할 결과를 등록하거나, 파일을 첨부하거나, 링크를 입력해 주세요.')
      }
      input.reviewer_id = reviewer
    }
    if ((action === 'result' || action === 'request') && url.trim()) {
      try {
        const link = new URL(url.trim())
        if (!['http:', 'https:'].includes(link.protocol) || link.username || link.password) throw new Error()
        input.url = link.href
      } catch { return setError('http 또는 https 주소를 입력해 주세요.') }
    }
    if (await mutate(() => postActivity(p, w, input))) {
      setMode('comment')
      setBody('')
      setUrl('')
      setReviewer('')
    } else if (isDecision) {
      setDecisionFailed(true)
    }
  }
  return <section className="st-activity" aria-label="활동 기록">
    {waiting && <p className="st-info">검토 중 · 승인 후 완료로 변경할 수 있어요.</p>}
    {changes && <p className="st-info">보완 요청 · 결과를 수정한 후 다시 검토를 요청하세요.</p>}
    {task.review_status === 'approved' && <p className="st-info">검토 완료 · 승인됨</p>}
    {phase === 'failed' ? <p role="alert">활동을 불러오지 못했어요. <button onClick={retry}>다시 시도</button></p>
      : phase === 'loading' && <p role="status">활동을 불러오는 중…</p>}
    {data && <ActivityFeed {...{ data, project, task, blocked, mutate }} editable={submitWork} author={task.author_id === memberId} />}
    <form className="st-compose" onSubmit={e => { e.preventDefault(); void send(kind) }}>
      {submitWork && <div className="st-line">{(['comment', 'result', 'request'] as const).map(value =>
        <button key={value} type="button" aria-pressed={kind === value} disabled={pending} onClick={() => {
          setMode(value); setError(''); message.current?.focus()
        }}>{value === 'comment' ? '댓글' : value === 'result' ? '결과 등록' : requestLabel}</button>)}</div>}
      {kind === 'request' && <select aria-label="검토자" required disabled={pending} value={reviewer} onChange={e => setReviewer(e.target.value)}>
        <option value="">{reviewers.length ? '검토자 선택' : '검토할 다른 팀원이 없어요.'}</option>
        {reviewers.map(({ id }) => <option key={id} value={id}>{memberLabel(project, id)}</option>)}
      </select>}
      {kind !== 'comment' && <input type="url" aria-label="결과 링크" placeholder="결과 링크 (https://…)" disabled={pending} value={url} onChange={e => setUrl(e.target.value)} />}
      <textarea maxLength={4000} ref={message} rows={2} disabled={pending} value={body} aria-label="활동 내용" onChange={e => setBody(e.target.value)}
        placeholder={kind === 'request' ? '검토할 부분을 알려 주세요.' : kind === 'result' ? '결과 설명' : decide ? '댓글 남기기 또는 보완할 내용 입력' : '댓글 남기기'} />
      {error && <p role="alert">{error}</p>}
      <div className="st-line">
        {submitWork && <>
          <input hidden type="file" ref={filePicker} accept="image/png,image/jpeg,image/webp,application/pdf" aria-label="이미지 또는 PDF 첨부"
            onChange={e => {
              const file = e.target.files?.[0]
              e.target.value = ''
              if (file) void mutate(() => uploadAttachment(p, w, file))
            }} />
          <button type="button" disabled={blocked} onClick={() => filePicker.current?.click()}>파일 첨부</button>
        </>}
        <button className={decide ? '' : 'st-primary'} disabled={blocked} type="submit">{kind === 'comment' ? '댓글 남기기' : kind === 'request' ? requestLabel : '결과 등록'}</button>
      </div>
      {decide && <div className="st-decide">
        <button type="button" disabled={blocked || decisionFailed || !data?.review_request_id} onClick={() => void send('changes')}>보완 요청</button>
        <button type="button" className="st-primary" disabled={blocked || decisionFailed || !data?.review_request_id} onClick={() => void send('approve')}>검토 완료</button>
      </div>}
      {decisionFailed && <p role="alert">검토 결정을 저장하지 못했어요. 최신 요청을 확인해 주세요. <button type="button" disabled={blocked} onClick={() => {
        setDecisionFailed(false)
        retry()
      }}>활동 새로고침</button></p>}
    </form>
  </section>
}