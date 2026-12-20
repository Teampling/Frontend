import { useEffect, useEffectEvent, useMemo, useRef, useState } from 'react'
import { ApiError, apiErrorMessage, isAccessFailure } from '../api/client'
import { localId, type Project } from '../data'
import { projectUrl } from '../shared/navigation'
import { submissionApi, type Plan, type Status } from './api'
import { fileSizeSummary, freshConfirmation, kstValue, newCondition, planIssues, sameSubmissionAction, submissionInstant } from './rules'
import { candidateName, checkGuide, issueLabels, kinds, PlanEditor } from './PlanEditor'
import { observeVisibleRefresh } from './freshness'
import { useListState } from '../shared/storage'
import { formatKoreanDate } from '../tasks/taskDates'
import { CheckProgress } from './CheckProgress'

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
    source: '완료 점검', source_verified: true, deadline: '', destination: '완료',
    submitter_id: '', backup_id: null,
    conditions: [{ ...newCondition('team'), id: localId(), work_id: null, event_id: null }],
  }
  return { ...status.plan, source_verified: true, deadline: kstValue(status.plan.deadline) }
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
    if (!signal.aborted) setMessage('최신 완료 상태를 불러왔어요.')
  })

  function save() {
    if (!editor) return
    const deadline = submissionInstant(editor.plan.deadline)
    if (!deadline) return
    void run(async signal => {
      const current = await readStatus(signal)
      if (!current || signal.aborted) return
      if (!current.can_edit || current.revision !== editor.revision) { changed(); return }
      // The server still expects a notice text and a destination; the simplified editor does not ask for them.
      const clean: Plan = {
        ...editor.plan,
        source: editor.plan.source.trim() || '완료 점검',
        source_verified: true,
        destination: editor.plan.destination.trim() || '완료',
      }
      const issues = planIssues(clean, current.members)
      if (issues.length) { setError(issues[0]); return }
      const next = await api.save({ ...clean, deadline }, editor.revision, signal)
      if (signal.aborted) return
      setStatus(next)
      setEditor(null)
      clearDraft()
      setMessage('완료 조건을 저장했어요.')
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
      setMessage('완료 파일 ZIP을 준비했어요.')
    })
  }

  function changed() { setError('완료 상태가 바뀌었어요. 최신 조건과 결과를 확인한 뒤 다시 시도하세요.') }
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
  const currentChecks = !checking && !stale
  const pendingIds = new Set(status?.checks.filter(check => check.issue).map(check => check.id))
  const passedCount = status ? status.checks.filter(check => !check.issue).length : 0
  const checkCount = status?.checks.length ?? 0
  const hasFiles = Boolean(plan?.conditions.some(condition => condition.kind === 'file'))
  const reportLabel = checking ? '확인 중…' : stale ? '최신 상태 확인 필요' : status?.report?.current
    ? '담당자가 남김' : status?.report ? '이전 결과의 기록만 있음' : '아직 없음'
  const conclusion = checking ? '최신 완료 상태를 확인하고 있어요.'
    : stale ? '최신 상태를 불러오지 못했어요. 마지막으로 확인한 내용이에요.'
      : status?.ready && status.report?.current ? '모든 항목을 확인했고, 최종 완료 기록도 남겼어요.'
        : status?.ready ? '모든 항목을 확인했어요. 완료 담당자가 최종 기록을 남겨 주세요.'
          : pendingIds.size ? `확인할 항목이 ${pendingIds.size}개 남았어요.`
            : checkCount ? '항목 확인은 끝났지만 아직 완료 준비가 되지 않았어요.'
              : '완료 담당자와 확인할 항목을 정리해 주세요.'
  return <section className="submission-page" aria-labelledby="submission-heading">
    <header className="submission-head">
      <h1 id="submission-heading">완료 점검</h1>
      <p>마감 전에 확인할 항목과 결과물을 한눈에 점검해요.</p>
    </header>
    {error && <p className="submission-error" role="alert">{error}</p>}
    {readError && <p className="submission-error" role="alert">{readError}</p>}
    <div className="submission-message" role="status" aria-live="polite">{checking && !plan ? '완료 상태 확인 중…' : busy && !checking ? '처리 중이에요…' : message}</div>
    {status && !checkingAccess && <>
      {hasDraft && <p className="submission-muted" role="status">작성 중인 완료 조건 초안이 있어요. 수정을 열면 이어서 쓸 수 있어요.</p>}
      {plan && <section className="submission-overview" aria-label="완료 요약">
        <p className="submission-conclusion">{conclusion}</p>
        {currentChecks && <CheckProgress passed={passedCount} total={checkCount} />}
        <dl className="submission-summary">
          <div><dt>완료 마감</dt><dd><strong><time dateTime={plan.deadline}>{formatKoreanDate(plan.deadline, { time: true })}</time></strong>
            <span className="submission-countdown">한국 시간 · {timeRemaining(plan.deadline)}</span></dd></div>
          <div><dt>완료 담당자</dt><dd><strong>{name(plan.submitter_id)}</strong>{plan.backup_id && ` · 예비 ${name(plan.backup_id)}`}</dd></div>
          <div className="submission-tally"><dt>진행 상태</dt><dd>
            {checking ? '확인 중…' : stale ? '최신 상태 확인 필요' : !checkCount ? '확인할 항목이 없어요' : <>
              {passedCount}/{checkCount} 확인 완료 · <span className={status.ready ? 'submission-ready' : 'submission-needs'}>{status.ready ? '준비 완료' : '확인 필요'}</span>
            </>}
          </dd></div>
          <div><dt>수동 완료 기록</dt><dd>{reportLabel}</dd></div>
        </dl>
        {!rolesValid && <p className="submission-error">팀장 {project.leader_id ? name(project.leader_id) : ''}이 현재 팀원으로 완료 담당자를 다시 지정해야 해요.</p>}
        <div className="submission-actions">
          {status.can_edit && !editor && <button type="button" disabled={blocked} onClick={() => openEditor()}>
            {hasDraft ? '초안 이어서 수정' : '조건 수정'}
          </button>}
          {hasFiles && <button type="button" className="submission-secondary" onClick={download}
            disabled={blocked || !status.can_download}>파일 ZIP 받기</button>}
          {assignedReporter && <button type="button" className="submission-secondary"
            onClick={() => reportHeading.current?.focus()}>{status.report?.current ? '완료 기록 보기' : '최종 완료 기록하기'}</button>}
        </div>
        {hasFiles && !checking && !stale && <p className="submission-muted">{status.can_download
          ? 'ZIP은 검사에 통과한 파일만 담고, 완료 기록은 남기지 않아요.'
          : '파일 조건을 모두 확인하면 ZIP을 받을 수 있어요.'}</p>}
      </section>}
      {!plan && !editor && <section className="submission-panel submission-empty">
        <h2>{status.can_edit ? '아직 완료 조건이 없어요' : '팀장이 완료 조건을 정하면 점검을 시작할 수 있어요'}</h2>
        <p className="submission-muted">{status.can_edit
          ? '완료 마감과 완료 담당자, 확인할 항목을 정해 주세요.'
          : '조건이 정해지면 여기에서 항목별 결과를 확인하고 최종 완료 기록을 남길 수 있어요.'}</p>
        {status.can_edit && <button type="button" disabled={blocked} onClick={() => openEditor()}>
          {hasDraft ? '초안 이어서 수정' : '완료 조건 설정'}
        </button>}
      </section>}
      {status.can_edit && editor && <PlanEditor status={status} plan={editor.plan} busy={busy} name={name}
        focusCondition={editor.focusCondition} stale={editor.revision !== status.revision} setPlan={next => setEditor({ ...editor, plan: next })}
        draftNote={editor.restored ? '닫아 두었던 초안을 이어서 열었어요. 저장 전까지 팀원에게 보이지 않아요.'
          : editorDirty ? '편집 내용은 초안으로 자동 저장돼요. 닫아도 다시 열면 이어서 쓸 수 있어요.' : undefined}
        discardDraft={editorDirty ? () => { clearDraft(); setEditor(null); setError('') } : undefined}
        save={save} saveBlocked={blocked} cancel={() => { setEditor(null); setError('') }} />}
      {plan && <>
        <section className="submission-panel" aria-labelledby="submission-checks-heading">
          <h2 id="submission-checks-heading">확인 항목</h2>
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
            const state = !currentChecks ? 'unknown' : check.issue ? 'pending' : 'passed'
            return <li key={condition.id} data-check={state}>
              <div>
                <div className="check-heading">
                  <h3>{condition.label}</h3>
                  <span className="check-state">{checking ? '확인 중' : stale ? '최신 상태 확인 필요' : check.issue ? '확인 필요' : '확인 완료'}</span>
                </div>
                <p>{kinds[condition.kind]}</p>
                {currentChecks && check.issue && check.issue !== 'confirmation' &&
                  <p className="submission-issue">{issueLabels[check.issue] ?? '확인이 필요해요.'}</p>}
                {currentChecks && check.issue && <p className="submission-hint">{checkGuide[condition.kind]}</p>}
                {candidate && <p>{candidateName(candidate)}</p>}
                {specs && <p>{specs}</p>}
                {size && <p>{size}</p>}
                {!checking && !stale && needsResult && (status.can_edit ? editor ?
                  <p>편집 중인 조건은 위 ‘조건 수정’에서 최신 결과를 고르세요.</p> :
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
        </section>
        <section className="submission-panel" aria-labelledby="submission-report-heading">
          <h2 id="submission-report-heading" ref={reportHeading} tabIndex={-1}>최종 완료 기록</h2>
          <p className="submission-muted">최종 확인을 마치면 완료 담당자가 메모를 남겨요.</p>
          {!assignedReporter && <p className="submission-muted">{name(plan.submitter_id)}{plan.backup_id ? ` 또는 예비 담당자 ${name(plan.backup_id)}` : ''}만 기록할 수 있어요.</p>}
          {assignedReporter && !status.can_report && !status.report?.current && <p className="submission-muted">{checking || stale ? '최신 완료 상태를 확인한 뒤 기록할 수 있어요.'
            : !rolesValid || !status.ready ? '확인 항목이 모두 준비되면 기록할 수 있어요.' : '현재는 기록을 저장할 수 없어요. 상태를 새로고침해 주세요.'}</p>}
          {status.report && <div className="submission-receipt">
            <strong>{checking || stale ? '최근 불러온 완료 기록' : status.report.current ? '최종 완료 기록' : '이전 결과의 완료 기록'}</strong>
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
              setMessage('완료 기록을 저장했어요.')
            })
          }}>
            <label>완료 메모
              <textarea id="submission-note" disabled={busy} required maxLength={1000} rows={2} value={note}
                placeholder="예: 최종 보고서와 발표 자료 확인을 마쳤어요."
                onChange={event => {
                  if (!note) setNoteSnapshot(status.snapshot)
                  setNote(event.target.value)
                }} />
              <small className="submission-count">{note.length}/1000자</small>
            </label>
            {!status.can_report && note && <p>기록 초안은 남겨 두었어요. 완료 조건을 다시 확인하세요.</p>}
            {status.can_report && noteOutdated && <p>이전 상태에서 쓴 초안이에요. 최신 결과를 확인하세요.{' '}
              <button type="button" disabled={blocked} onClick={() => setNoteSnapshot(status.snapshot)}>현재 결과에 이 초안 사용</button></p>}
            <button type="submit" disabled={blocked || !status.can_report || noteOutdated || !note.trim()}>완료 기록 저장</button>
          </form>}
        </section>
      </>}
    </>}
    <footer className="submission-footer">
      {project.due && <p className="submission-muted">프로젝트 종료일 <time dateTime={project.due}>{formatKoreanDate(project.due)}</time> · 완료 마감과 별도예요</p>}
      <button type="button" className="submission-secondary" disabled={busy || checking} onClick={refresh}>상태 새로고침</button>
    </footer>
  </section>
}

export function SubmissionPage(props: Props) {
  return <SubmissionView key={props.project.id + ':' + props.memberId} {...props} />
}
