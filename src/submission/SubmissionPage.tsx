import { useEffect, useEffectEvent, useMemo, useRef, useState, type FormEvent } from 'react'
import { ApiError, apiErrorMessage, isAccessFailure } from '../api/client'
import { type Project } from '../data'
import { projectUrl } from '../shared/navigation'
import { submissionApi, type Plan, type Status } from './api'
import { fileSizeSummary, freshConfirmation, kstValue, planIssues, sameSubmissionAction, submissionInstant } from './rules'
import { candidateName, checkGuide, issueLabels, kinds, PlanEditor } from './PlanEditor'
import { observeVisibleRefresh } from './freshness'
import { useListState } from '../shared/storage'
import { formatKoreanDate } from '../tasks/taskDates'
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

const koreanTime = (instant: string) => formatKoreanDate(instant, { time: true }) + ' (한국 시간)'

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
  type EditorState = { revision: number; plan: Plan; base: Plan; focusCondition: string | null; restored?: boolean }
  const [editor, setEditor] = useState<EditorState | null>(null)
  // The plan draft survives closing the editor and leaving the page (this tab),
  // keyed to the revision it was written against.
  const [savedDraft, setSavedDraft] = useListState<{ revision: number; plan: Plan; base: Plan } | null>(
    `submission-draft-${memberId}/${project.id}`, null)
  const editorDirty = Boolean(editor && JSON.stringify(editor.plan) !== JSON.stringify(editor.base))
  const lastDraft = useRef<string | undefined>(undefined)
  useEffect(() => {
    if (!editor) return
    const draft = editorDirty ? { revision: editor.revision, plan: editor.plan, base: editor.base } : null
    const serialized = JSON.stringify(draft)
    if (lastDraft.current === serialized) return
    lastDraft.current = serialized
    setSavedDraft(draft)
    // setSavedDraft is recreated each render; the serialized guard above is the real dependency.
  }, [editor, editorDirty])
  const clearDraft = () => { lastDraft.current = undefined; setSavedDraft(null) }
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
      if (!next.can_edit) { setEditor(null); clearDraft() }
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
        clearDraft()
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
    if (!signal.aborted) setMessage('최신 제출 상태를 불러왔어요.')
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
      clearDraft()
      setMessage('제출 조건을 저장했어요.')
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
      setMessage('제출 파일 ZIP을 준비했어요.')
    })
  }

  function changed() { setError('제출 상태가 바뀌었어요. 최신 조건과 결과를 확인한 뒤 다시 시도하세요.') }
  const blocked = busy || checking || stale
  const plan = status?.plan
  const noteOutdated = Boolean(note && noteSnapshot !== status?.snapshot)
  const rolesValid = plan && status && [plan.submitter_id, plan.backup_id].every(id => !id || status.members.includes(id))
  const assignedReporter = plan && (plan.submitter_id === memberId || plan.backup_id === memberId)
  const openEditor = (focusCondition: string | null = null) => {
    if (!status?.can_edit || blocked || editor) return
    if (savedDraft && savedDraft.revision === status.revision) {
      setEditor({ ...savedDraft, focusCondition, restored: true })
    } else {
      if (savedDraft) clearDraft()
      const plan = initialPlan(status)
      setEditor({ revision: status.revision, plan, base: plan, focusCondition })
    }
  }
  const hasDraft = Boolean(savedDraft && status && savedDraft.revision === status.revision && !editor)
  const pendingIds = new Set(status?.checks.filter(check => check.issue).map(check => check.id))
  const reportLabel = checking ? '제출 기록 확인 중…' : stale ? '최신 기록 확인 필요' : status?.report?.current
    ? '담당자가 수동으로 기록함' : status?.report ? '이전 결과의 수동 기록만 있음' : '아직 제출 기록 없음'
  return <section className="submission-page" aria-labelledby="submission-heading">
    <div>
      <h1 id="submission-heading">제출 점검</h1>
      <p>제출 공지와 팀의 결과물을 비교해 빠진 게 없는지 확인해요. <strong>외부 제출처로 자동 제출되지 않아요.</strong></p>
    </div>
    {error && <p className="submission-error" role="alert">{error}</p>}
    {readError && <p className="submission-error" role="alert">{readError}</p>}
    <div className="submission-message" role="status" aria-live="polite">{checking && !plan ? '제출 상태 확인 중…' : busy && !checking ? '처리 중이에요…' : message}</div>
    {status && !checkingAccess && <>
      {plan && <section className="submission-panel submission-overview" aria-label="제출 마감과 제출 상태">
        <p className="submission-conclusion">{checking ? '최신 제출 상태를 확인하고 있어요.'
          : stale ? '최신 상태를 불러오지 못했어요. 아래 내용은 마지막으로 확인한 상태예요.'
            : status.ready && status.report?.current ? '제출 준비가 끝났고, 수동 제출 기록도 남겼어요. 제출처 접수 여부는 제출처에서 확인해 주세요.'
              : status.ready ? '제출 준비가 끝났어요. 제출 담당자는 직접 제출한 뒤 기록을 남겨 주세요.'
                : `아직 준비가 끝나지 않았어요. ${pendingIds.size ? '아래에서 ‘확인 필요’ 항목을 먼저 살펴보세요.' : '제출 담당자와 예비 담당자를 확인해 주세요.'}`}</p>
        <dl className="submission-details submission-duty">
          <div><dt>제출 마감</dt><dd><strong><time dateTime={plan.deadline}>{formatKoreanDate(plan.deadline, { time: true })}</time></strong>
            <span className="submission-countdown">한국 시간 · {timeRemaining(plan.deadline)}</span></dd></div>
          <div><dt>제출 담당자</dt><dd><strong>{name(plan.submitter_id)}</strong>{plan.backup_id && ` · 예비 ${name(plan.backup_id)}`}</dd></div>
          <div><dt>제출처</dt><dd>{plan.destination}</dd></div>
        </dl>
        <dl className="submission-statuses">
          <div><dt>준비 점검</dt><dd className={!checking && !stale && status.ready ? 'submission-ready' : ''}>
            {checking ? '최신 결과 확인 중…' : stale ? '최신 상태 확인 필요' : <>
              등록한 조건 {status.checks.filter(check => !check.issue).length}/{status.checks.length}개 통과
              {status.ready ? '' : ` · ${status.checks.some(check => check.issue) ? '확인 필요' : '제출 준비 미완료'}`}
            </>}
          </dd></div>
          <div><dt>수동 제출 기록</dt><dd>{reportLabel}</dd></div>
          <div><dt>제출처 접수</dt><dd>이 앱은 접수 여부를 확인하지 않아요.</dd></div>
        </dl>
        {!rolesValid && <p className="submission-error">팀장 {project.leader_id ? name(project.leader_id) : ''}이 현재 팀원으로 제출 담당자를 다시 지정해야 해요.</p>}
        {(assignedReporter || status.report) && <button type="button" className="submission-secondary"
          onClick={() => reportHeading.current?.focus()}>{status.report ? '수동 제출 기록 보기' : '수동 제출 기록으로 이동'}</button>}
        <details><summary>확인한 제출 공지 원문 보기</summary><p className="submission-source">{plan.source}</p></details>
      </section>}
      {!plan && !editor && <div>
        <h2>{status.can_edit ? '먼저 제출 공지를 준비하세요' : '팀장이 제출 조건을 설정하면 점검을 시작할 수 있어요'}</h2>
        <ol className="submission-guide">
          <li><strong>팀장</strong>은 공지를 붙여 넣고 마감, 제출처, 담당자와 확인할 항목을 저장해요.</li>
          <li><strong>팀원</strong>은 할 일에 결과를 올리고 검토를 받아요. 팀장이 최신 결과를 연결하면 각자 맡은 항목을 확인해요.</li>
          <li><strong>제출 담당자</strong>는 지정된 제출처(이메일, 드라이브, 포털 등)에 직접 제출한 뒤 여기에 기록을 남겨요.</li>
        </ol>
      </div>}
      {hasDraft && <p role="status">작성 중인 제출 조건 초안이 있어요. 편집을 열면 이어서 쓸 수 있어요.</p>}
      {status.can_edit && !editor && <button type="button" disabled={blocked} onClick={() => openEditor()}>
        {hasDraft ? '초안 이어서 편집' : plan ? '제출 조건 편집' : '제출 조건 설정'}
      </button>}
      {status.can_edit && editor && <PlanEditor status={status} plan={editor.plan} busy={busy} name={name}
        focusCondition={editor.focusCondition} stale={editor.revision !== status.revision} setPlan={next => setEditor({ ...editor, plan: next })}
        draftNote={editor.restored ? '닫아 두었던 초안을 이어서 열었어요. 저장 전까지 팀원에게 보이지 않아요.'
          : editorDirty ? '편집 내용을 초안으로 자동 저장하고 있어요. 닫아도 다시 열면 이어서 쓸 수 있어요.' : undefined}
        discardDraft={editorDirty ? () => { clearDraft(); setEditor(null); setError('') } : undefined}
        save={save} saveBlocked={blocked} cancel={() => { setEditor(null); setError('') }} />}
      {plan && <>
        <section className="submission-panel" aria-labelledby="submission-checks-heading">
          <h2 id="submission-checks-heading">조건별 확인</h2>
          <ul className="submission-checks">{plan.conditions.slice().sort((a, b) =>
            Number(pendingIds.has(b.id)) - Number(pendingIds.has(a.id))).map(condition => {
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
                {check.issue && <p className="submission-hint">{checkGuide[condition.kind]}</p>}
                {candidate && <p>{candidateName(candidate)}</p>}
                {specs && <p>{specs}</p>}
                {size && <p>{size}</p>}
                {check.issue && check.issue !== 'confirmation' && <p>{issueLabels[check.issue] ?? '확인이 필요해요.'}</p>}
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
                  setMessage(check.confirmed_by_me ? '내 확인을 취소했어요.' : '내 확인을 저장했어요.')
                })}>
                {check.confirmed_by_me ? '내 확인 취소' : condition.kind === 'link' ? '접근 확인' : '내 확인 저장'}
              </button>}
            </li>
          })}</ul>
          {plan.conditions.some(condition => condition.kind === 'file') && <div className="submission-actions">
            <button type="button" className="submission-secondary" onClick={download} disabled={blocked || !status.can_download}>
              확인된 파일 ZIP 다운로드
            </button>
            <p className="submission-muted">{checking || stale ? '최신 상태를 확인한 뒤 받을 수 있어요.' : !status.can_download
              ? '파일 조건을 먼저 확인해 주세요. ZIP은 검사에 통과한 파일 최대 20개, 합계 50 MiB까지 받을 수 있어요.'
              : '파일 이름에 순번을 붙여 받아요. ZIP 다운로드는 실제 제출이 아니에요.'}</p>
          </div>}
        </section>
        <section className="submission-panel" aria-labelledby="submission-report-heading">
          <h2 id="submission-report-heading" ref={reportHeading} tabIndex={-1}>수동 제출 기록</h2>
          <p>실제로 {plan.destination}에 제출한 뒤, 제출 담당자가 접수번호나 메모를 남겨요. 접수 확인은 제출처에서 직접 해 주세요.</p>
          {!assignedReporter && <p className="submission-muted">{name(plan.submitter_id)}{plan.backup_id ? ` 또는 예비 담당자 ${name(plan.backup_id)}` : ''}만 기록할 수 있어요.</p>}
          {assignedReporter && !status.can_report && !status.report?.current && <p className="submission-muted">{checking || stale ? '최신 제출 상태를 확인한 뒤 기록할 수 있어요.'
            : !rolesValid || !status.ready ? '제출 조건을 다시 확인해 주세요. 등록한 조건이 준비되면 기록할 수 있어요.' : '현재는 기록을 저장할 수 없어요. 상태를 새로고침해 주세요.'}</p>}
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
              setMessage('제출 기록을 저장했어요.')
            })
          }}>
            <label>접수번호 또는 메모
              <textarea id="submission-note" disabled={busy} required maxLength={1000} rows={3} value={note}
                onChange={event => {
                  if (!note) setNoteSnapshot(status.snapshot)
                  setNote(event.target.value)
                }} />
              <small className="submission-count">{note.length}/1000자</small>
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
      {project.due && <p className="submission-muted">프로젝트 종료일 <time dateTime={project.due}>{formatKoreanDate(project.due)}</time> · 제출 마감과 별도예요</p>}
      <button type="button" className="submission-secondary" disabled={busy || checking} onClick={refresh}>상태 새로고침</button>
    </footer>
  </section>
}

export function SubmissionPage(props: Props) {
  return <SubmissionView key={props.project.id + ':' + props.memberId} {...props} />
}
