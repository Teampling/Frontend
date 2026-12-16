import { useEffect, useEffectEvent, useMemo, useRef, useState, type FormEvent } from 'react'
import { ApiError, apiErrorMessage, isAccessFailure } from '../api/client'
import { type Project } from '../data'
import { projectUrl } from '../shared/navigation'
import { submissionApi, type Plan, type Status } from './api'
import { fileSizeSummary, freshConfirmation, kstValue, planIssues, sameSubmissionAction, submissionInstant } from './rules'
import { candidateName, issueLabels, kinds, PlanEditor } from './PlanEditor'
import { observeVisibleRefresh } from './freshness'
import './submission.css'

type Props = { project: Project; memberId: string; reload: () => Promise<void> }

function timeRemaining(instant: string) {
  const remaining = Date.parse(instant) - Date.now()
  if (!Number.isFinite(remaining)) return ''
  if (remaining <= 0) return '마감 지남'
  const minutes = Math.ceil(remaining / 60000)
  if (minutes <= 1) return '1분 이내 마감'
  const hours = Math.floor(minutes / 60)
  if (hours >= 24) return `${Math.floor(hours / 24)}일 ${hours % 24}시간 남음`
  return hours ? `${hours}시간 ${minutes % 60}분 남음` : `${minutes}분 남음`
}

const assignmentTime = new Intl.DateTimeFormat('ko-KR', {
  year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', hourCycle: 'h23', timeZone: 'Asia/Seoul',
})
const koreanTime = (instant: string) => new Intl.DateTimeFormat('ko-KR', {
  dateStyle: 'medium', timeStyle: 'short', timeZone: 'Asia/Seoul',
}).format(new Date(instant)) + ' (한국 시간)'

function initialPlan(status: Status): Plan {
  if (!status.plan) return {
    source: '', source_verified: false, deadline: '', destination: '',
    submitter_id: '', backup_id: null, conditions: [],
  }
  return { ...status.plan, source_verified: false, deadline: kstValue(status.plan.deadline) }
}

function SubmissionView({ project, memberId, reload }: Props) {
  const api = useMemo(() => submissionApi(project.id), [project.id])
  const [status, setStatus] = useState<Status | null>(null)
  const [editor, setEditor] = useState<{ revision: number; plan: Plan; focusCondition: string | null } | null>(null)
  const reportHeading = useRef<HTMLHeadingElement>(null)
  const [error, setError] = useState('')
  const [readError, setReadError] = useState('')
  const [message, setMessage] = useState('')
  const [note, setNote] = useState('')
  const [noteSnapshot, setNoteSnapshot] = useState('')
  const [busy, setBusy] = useState(false)
  const [checking, setChecking] = useState(true)
  const [stale, setStale] = useState(false)
  const [checkingAccess, setCheckingAccess] = useState(false)
  const request = useRef<AbortController | null>(null)
  const name = (id: string) => {
    const index = status?.members.indexOf(id) ?? -1
    const label = project.member_records?.find(member => member.id === id)?.username
      ?? (index >= 0 ? `팀원 ${index + 1}` : '이전 팀원')
    return id === memberId ? `${label} (나)` : label
  }

  async function readStatus(signal: AbortSignal) {
    setChecking(true)
    try {
      const next = await api.read(signal)
      if (signal.aborted) return false
      setStatus(next)
      setStale(false)
      setReadError('')
      if (!next.can_edit) setEditor(null)
      // Temporary unreadiness (new file, open revision) must not discard a receipt draft.
      if (next.plan?.submitter_id !== memberId && next.plan?.backup_id !== memberId) setNote('')
      setCheckingAccess(false)
      return next
    } catch (cause) {
      if (signal.aborted) return false
      setReadError(apiErrorMessage(cause))
      setStale(true)
      if (isAccessFailure(cause)) {
        setStatus(null)
        setEditor(null)
        setNote('')
        setCheckingAccess(false)
        await reload().catch(() => {})
      }
      return false
    } finally {
      if (!signal.aborted) setChecking(false)
    }
  }

  const autoCheck = useEffectEvent(() => {
    if (request.current) return
    const controller = new AbortController()
    request.current = controller
    void readStatus(controller.signal).finally(() => {
      if (request.current === controller) request.current = null
    })
  })
  useEffect(() => {
    autoCheck()
    const stop = observeVisibleRefresh(autoCheck)
    return () => {
      stop()
      request.current?.abort()
      request.current = null
    }
  }, [api, memberId])

  async function run(action: (signal: AbortSignal) => Promise<void>) {
    if (request.current) return
    const controller = new AbortController()
    const { signal } = controller
    request.current = controller
    setBusy(true)
    setError('')
    setMessage('')
    try {
      await action(signal)
    } catch (cause) {
      if (signal.aborted) return
      setError(apiErrorMessage(cause))
      if (isAccessFailure(cause)) {
        setCheckingAccess(true)
        await readStatus(signal)
      } else if (cause instanceof ApiError && cause.status === 409) {
        await readStatus(signal)
      }
    } finally {
      if (!signal.aborted) {
        request.current = null
        setBusy(false)
      }
    }
  }

  const refresh = () => void run(async signal => {
    if (!await readStatus(signal) || signal.aborted) return
    await reload()
    if (!signal.aborted) setMessage('최신 제출 상태를 불러왔습니다.')
  })

  function save(event: FormEvent) {
    event.preventDefault()
    if (!editor || !editor.plan.source_verified) return
    const deadline = submissionInstant(editor.plan.deadline)
    if (!deadline) return
    void run(async signal => {
      const current = await readStatus(signal)
      if (!current || signal.aborted) return
      if (!current.can_edit || current.revision !== editor.revision) { changed(); return }
      const issues = planIssues(editor.plan, current.members)
      if (issues.length) { setError(issues[0]); return }
      const next = await api.save({ ...editor.plan, deadline }, editor.revision, signal)
      if (signal.aborted) return
      setStatus(next)
      setEditor(null)
      setMessage('제출 조건을 저장했습니다.')
    })
  }

  function download() {
    if (!status) return
    void run(async signal => {
      const current = await readStatus(signal)
      if (!current || signal.aborted) return
      if (!sameSubmissionAction(status, current, 'can_download')) { changed(); return }
      const file = await api.zip(current.snapshot, signal)
      if (signal.aborted) return
      const url = URL.createObjectURL(file)
      const anchor = document.createElement('a')
      anchor.href = url
      anchor.download = 'teampling-submission.zip'
      document.body.append(anchor)
      anchor.click()
      anchor.remove()
      window.setTimeout(() => URL.revokeObjectURL(url), 30000)
      setMessage('제출 파일 ZIP을 준비했습니다.')
    })
  }

  function changed() { setError('제출 상태가 바뀌었어요. 최신 조건과 결과를 확인한 뒤 다시 시도하세요.') }
  const blocked = busy || checking || stale
  const plan = status?.plan
  const noteOutdated = Boolean(note && noteSnapshot !== status?.snapshot)
  const rolesValid = plan && status && [plan.submitter_id, plan.backup_id].every(id => !id || status.members.includes(id))
  const assignedReporter = plan && (plan.submitter_id === memberId || plan.backup_id === memberId)
  const openEditor = (focusCondition: string | null = null) => {
    if (status?.can_edit && !blocked && !editor) setEditor({ revision: status.revision, plan: initialPlan(status), focusCondition })
  }
  const reportLabel = checking ? '제출 기록 확인 중…' : stale ? '최신 기록 확인 필요' : status?.report?.current
    ? '담당자가 수동으로 기록함' : status?.report ? '이전 결과의 수동 기록만 있음' : '아직 제출 기록 없음'
  return <section className="submission-page" aria-labelledby="submission-heading">
    <h1 id="submission-heading">제출 점검</h1>
    {error && <p className="submission-error" role="alert">{error}</p>}
    {readError && <p className="submission-error" role="alert">{readError}</p>}
    <div className="submission-message" role="status" aria-live="polite">{checking && !plan ? '제출 상태 확인 중…' : busy && !checking ? '처리 중입니다…' : message}</div>
    {status && !checkingAccess && <>
      {plan && <section className="submission-panel submission-overview" aria-label="과제 마감과 제출 상태">
        <dl className="submission-details submission-duty">
          <div><dt>과제 마감</dt><dd><strong><time dateTime={plan.deadline}>{assignmentTime.format(new Date(plan.deadline))}</time></strong>
            <span className="submission-countdown">한국 시간 · {timeRemaining(plan.deadline)}</span></dd></div>
          <div><dt>제출 담당자</dt><dd><strong>{name(plan.submitter_id)}</strong>{plan.backup_id && ` · 예비 ${name(plan.backup_id)}`}</dd></div>
          <div><dt>제출처</dt><dd>{plan.destination}</dd></div>
        </dl>
        <dl className="submission-statuses">
          <div><dt>준비 점검</dt><dd className={!checking && !stale && status.ready ? 'submission-ready' : ''}>
            {checking ? '최신 결과 확인 중…' : stale ? '최신 상태 확인 필요' : <>
              등록한 조건 {status.checks.filter(check => !check.issue).length}개 통과
              {status.ready ? '' : ` · ${status.checks.some(check => check.issue) ? '확인 필요' : '제출 준비 미완료'}`}
            </>}
          </dd></div>
          <div><dt>수동 제출 기록</dt><dd>{reportLabel}</dd></div>
          <div><dt>제출처 접수</dt><dd>이 앱은 접수 여부를 확인하지 않습니다.</dd></div>
        </dl>
        {!rolesValid && <p className="submission-error">팀장 {project.leader_id ? name(project.leader_id) : ''}이 현재 팀원으로 제출 담당자를 다시 지정해야 합니다.</p>}
        {(assignedReporter || status.report) && <button type="button" className="submission-secondary"
          onClick={() => reportHeading.current?.focus()}>{status.report ? '수동 제출 기록 보기' : '수동 제출 기록으로 이동'}</button>}
        <details><summary>확인한 과제 원문 보기</summary><p className="submission-source">{plan.source}</p></details>
      </section>}
      {!plan && <p>{status.can_edit ? '과제 안내를 붙여 넣고 제출 조건을 설정하세요.' : '팀장이 아직 제출 조건을 저장하지 않았습니다.'}</p>}
      {status.can_edit && !editor && <button type="button" disabled={blocked} onClick={() => openEditor()}>
        {plan ? '제출 조건 편집' : '제출 조건 설정'}
      </button>}
      {status.can_edit && editor && <PlanEditor status={status} plan={editor.plan} busy={busy} name={name}
        focusCondition={editor.focusCondition} stale={editor.revision !== status.revision} setPlan={next => setEditor({ ...editor, plan: next })}
        save={save} saveBlocked={blocked} cancel={() => { setEditor(null); setError('') }} />}
      {plan && <>
        <section className="submission-panel" aria-labelledby="submission-checks-heading">
          <h2 id="submission-checks-heading">조건별 확인</h2>
          <ul className="submission-checks">{plan.conditions.map(condition => {
            const check = status.checks.find(item => item.id === condition.id)
            if (!check) return null
            const candidate = status.candidates.find(item => item.event_id === condition.event_id && item.work_id === condition.work_id)
            const sourceWork = project.tasks.find(work => work.id === condition.work_id)
            const canReplace = sourceWork && (sourceWork.author_id === memberId || sourceWork.assignee_ids?.includes(memberId))
            const linked = condition.kind === 'file' || condition.kind === 'link'
            const needsResult = linked && check.issue && ['missing', 'superseded', 'format', 'filename', 'size', 'link'].includes(check.issue)
            const size = condition.kind === 'file' && fileSizeSummary(candidate?.size ?? null, condition.max_bytes, plan.source)
            const specs = [condition.filename && `이름 ${condition.filename}`, condition.format && `형식 ${condition.format.toUpperCase()}`].filter(Boolean).join(' · ')
            const resultLabel = condition.kind === 'file' ? '최신 파일 선택' : '최신 링크 선택'
            return <li key={condition.id}>
              <div>
                <h3>{condition.label}</h3>
                <p>{kinds[condition.kind]} · {check.issue ? '확인 필요' : '확인 완료'}</p>
                {candidate && <p>{candidateName(candidate)}</p>}
                {specs && <p>{specs}</p>}
                {size && <p>{size}</p>}
                {check.issue && check.issue !== 'confirmation' && <p>{issueLabels[check.issue] ?? '확인이 필요합니다.'}</p>}
                {!checking && !stale && needsResult && (status.can_edit ? editor ?
                  <p>편집 중인 조건의 ‘낼 것과 담당’ 단계에서 최신 결과를 선택하세요.</p> :
                  <button type="button" className="submission-secondary" disabled={blocked} onClick={() => openEditor(condition.id)}>{resultLabel}</button>
                  : canReplace && sourceWork ?
                    <p><a href={projectUrl(project, 'work/' + sourceWork.id)}>{condition.kind === 'file' ? '할 일에서 새 파일 올리기' : '할 일에서 결과 링크 등록하기'}</a> · 이미 새 결과가 있다면 팀장에게 재연결을 요청하세요.</p>
                    : <p>팀장 {project.leader_id ? name(project.leader_id) : ''}에게 최신 결과 재연결을 요청하세요.</p>)}
                {!checking && !stale && check.issue === 'review' && sourceWork && <p>
                  {sourceWork.reviewer_id && `${name(sourceWork.reviewer_id)} 검토 담당 · `}<a href={projectUrl(project, 'work/' + sourceWork.id)}>할 일에서 검토 상태 보기</a>
                </p>}
                {condition.kind === 'individual' && <p>팀원 {check.confirmed_count}/{check.required_count}명 확인</p>}
                {candidate?.url && <p>
                  <a href={candidate.url} target="_blank" rel="noopener noreferrer">작업 결과 링크 열기 (새 탭)</a>
                  {check.issue === 'confirmation' && ' · 링크를 연 뒤 접근 여부를 확인하세요.'}
                </p>}
                {condition.kind === 'link' && check.issue === 'confirmation' && !check.can_confirm &&
                  <p>링크를 올린 팀원 외에 다른 팀원이 접근을 확인해야 합니다.</p>}
              </div>
              {check.can_confirm && <button type="button" className="submission-secondary" disabled={blocked}
                onClick={() => void run(async signal => {
                  const current = await readStatus(signal)
                  if (!current || signal.aborted) return
                  const fresh = freshConfirmation(current.checks, check)
                  if (!fresh) { changed(); return }
                  const next = await api.confirm(fresh, signal)
                  if (signal.aborted) return
                  setStatus(next)
                  setMessage(check.confirmed_by_me ? '내 확인을 취소했습니다.' : '내 확인을 저장했습니다.')
                })}>
                {check.confirmed_by_me ? '내 확인 취소' : condition.kind === 'link' ? '접근 확인' : '내 확인 저장'}
              </button>}
            </li>
          })}</ul>
          {plan.conditions.some(condition => condition.kind === 'file') && <div className="submission-actions">
            <button type="button" className="submission-secondary" onClick={download} disabled={blocked || !status.can_download}>
              확인된 파일 ZIP 다운로드
            </button>
            <p className="submission-muted">{checking || stale ? '최신 상태 확인 후 받을 수 있습니다.' : !status.can_download
              ? '파일 조건을 먼저 확인하세요. ZIP은 검사에 통과한 파일 최대 20개, 합계 50 MiB까지 받을 수 있습니다.'
              : '파일 이름에 순번을 붙여 받습니다. ZIP 다운로드는 실제 제출이 아닙니다.'}</p>
          </div>}
        </section>
        <section className="submission-panel" aria-labelledby="submission-report-heading">
          <h2 id="submission-report-heading" ref={reportHeading} tabIndex={-1}>수동 제출 기록</h2>
          <p>실제로 {plan.destination}에 제출한 뒤, 제출 담당자가 접수번호나 메모를 남깁니다. 접수 확인은 제출처에서 직접 하세요.</p>
          {!assignedReporter && <p className="submission-muted">{name(plan.submitter_id)}{plan.backup_id ? ` 또는 예비 담당자 ${name(plan.backup_id)}` : ''}만 기록할 수 있습니다.</p>}
          {assignedReporter && !status.can_report && !status.report?.current && <p className="submission-muted">{checking || stale ? '최신 제출 상태를 확인한 뒤 기록할 수 있습니다.'
            : !rolesValid || !status.ready ? '제출 조건을 다시 확인하세요. 등록한 조건이 준비되면 기록할 수 있습니다.' : '현재는 기록을 저장할 수 없습니다. 상태를 새로고침하세요.'}</p>}
          {status.report && <div className="submission-receipt">
            <strong>{checking || stale ? '최근 불러온 수동 기록' : status.report.current ? '현재 결과의 수동 기록' : '이전 조건 또는 결과의 수동 기록'}</strong>
            <p>{name(status.report.actor_id)} · {koreanTime(status.report.created_at)}</p>
            <p className="submission-source">{status.report.note}</p>
          </div>}
          {(status.can_report || note) && <form onSubmit={event => {
            event.preventDefault()
            if (blocked || !status.can_report || noteOutdated || !note.trim()) return
            void run(async signal => {
              const current = await readStatus(signal)
              if (!current || signal.aborted) return
              if (!sameSubmissionAction(status, current, 'can_report')) { changed(); return }
              const next = await api.report(current.snapshot, note, signal)
              if (signal.aborted) return
              setStatus(next)
              setNote('')
              setMessage('제출 기록을 저장했습니다.')
            })
          }}>
            <label>접수번호 또는 메모
              <textarea id="submission-note" disabled={busy} required maxLength={1000} rows={3} value={note}
                onChange={event => {
                  if (!note) setNoteSnapshot(status.snapshot)
                  setNote(event.target.value)
                }} />
            </label>
            {!status.can_report && note && <p>기록 초안은 남겨 두었어요. 제출 조건을 다시 확인하세요.</p>}
            {status.can_report && noteOutdated && <p>이전 상태에서 쓴 초안이에요. 제출한 결과와 접수번호를 확인하세요.{' '}
              <button type="button" disabled={blocked} onClick={() => setNoteSnapshot(status.snapshot)}>현재 결과에 이 초안 사용</button></p>}
            <button type="submit" disabled={blocked || !status.can_report || noteOutdated || !note.trim()}>수동 제출 기록 저장</button>
          </form>}
        </section>
      </>}
    </>}
    <footer className="submission-actions submission-footer">
      {project.due && <p className="submission-muted">프로젝트 종료일 <time dateTime={project.due}>{project.due}</time> · 과제 마감과 별도</p>}
      <button type="button" className="submission-secondary" disabled={busy || checking} onClick={refresh}>상태 새로고침</button>
    </footer>
  </section>
}

export function SubmissionPage(props: Props) {
  return <SubmissionView key={props.project.id + ':' + props.memberId} {...props} />
}
