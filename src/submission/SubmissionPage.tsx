import { useEffect, useEffectEvent, useMemo, useRef, useState, type FormEvent } from 'react'
import { ApiError, apiErrorMessage, isAccessFailure } from '../api/client'
import { localId, type Project } from '../data'
import { submissionApi, type Candidate, type Condition, type Plan, type Status } from './api'
import { formats, freshConfirmation, kstValue, newCondition, propose, sameSubmissionAction, type ConditionFields, type Kind } from './rules'
import { observeVisibleRefresh } from './freshness'
import './submission.css'

type Props = { project: Project; memberId: string; reload: () => Promise<void> }

const kinds: Record<Kind, string> = {
  file: '팀 · 파일 검사', link: '팀 · 링크 접근 확인', team: '팀 · 직접 확인', individual: '개인 · 각자 확인',
}
const issueLabels: Record<string, string> = {
  missing: '사용할 수 있는 작업 결과를 연결하세요.',
  superseded: '작업 결과가 바뀌었습니다. 제출할 최신 결과를 다시 연결하세요.',
  review: '선택한 결과에 대한 최신 작업 검토 승인이 필요합니다.',
  format: '첨부파일 형식이 조건과 일치하지 않습니다.',
  filename: '첨부파일 이름이 조건과 일치하지 않습니다.',
  size: '첨부파일 크기가 조건과 일치하지 않습니다.',
  link: '열 수 있는 HTTP 또는 HTTPS 링크가 필요합니다.',
}

const addId = (fields: ConditionFields): Condition =>
  ({ ...fields, id: localId(), work_id: null, event_id: null })
const candidateName = (candidate: Candidate) =>
  [candidate.title, candidate.filename ?? '결과 링크', candidate.version && `v${candidate.version}`].filter(Boolean).join(' · ')
const sizeLabel = (bytes: number) => `${new Intl.NumberFormat('ko-KR').format(bytes)}바이트`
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

function ConditionEditor({ condition, candidates, number, onChange, onRemove }: {
  condition: Condition; candidates: Candidate[]; number: number
  onChange: (condition: Condition) => void; onRemove: () => void
}) {
  const choices = candidates.filter(candidate => candidate.kind === condition.kind)
  const selected = choices.find(candidate => candidate.event_id === condition.event_id && candidate.work_id === condition.work_id)
  return <fieldset className="submission-condition">
    <legend>조건 {number}</legend>
    <div className="submission-grid">
      <label>확인 방법
        <select value={condition.kind} onChange={event => onChange({
          ...condition, ...newCondition(event.target.value as Kind, condition.label), work_id: null, event_id: null,
        })}>
          {Object.entries(kinds).map(([kind, label]) => <option key={kind} value={kind}>{label}</option>)}
        </select>
      </label>
      <label>조건 이름
        <input required maxLength={200} value={condition.label}
          onChange={event => onChange({ ...condition, label: event.target.value })} />
      </label>
    </div>
    {(condition.kind === 'file' || condition.kind === 'link') && <label>연결할 작업 결과
      <select value={condition.event_id ?? ''} onChange={event => {
        const candidate = choices.find(item => item.event_id === event.target.value)
        onChange({ ...condition, event_id: candidate?.event_id ?? null, work_id: candidate?.work_id ?? null })
      }}>
        <option value="">나중에 연결</option>
        {!selected && condition.event_id && <option value={condition.event_id}>기존 연결 · 최신 결과 선택 필요</option>}
        {choices.map(candidate => <option key={candidate.event_id} value={candidate.event_id}>{candidateName(candidate)}</option>)}
      </select>
    </label>}
    {selected?.issue && <p className="submission-muted">{issueLabels[selected.issue]}</p>}
    {condition.kind === 'file' && <div className="submission-grid">
      <label>정확한 파일 이름
        <input placeholder="예: 3조_최종.pdf" maxLength={180} value={condition.filename ?? ''}
          onChange={event => onChange({ ...condition, filename: event.target.value || null })} />
      </label>
      <label>파일 형식
        <select value={condition.format ?? ''} onChange={event =>
          onChange({ ...condition, format: event.target.value as Condition['format'] || null })}>
          <option value="">업로드 지원 형식 모두</option>
          {formats.map(format => <option key={format} value={format}>{format.toUpperCase()}</option>)}
        </select>
      </label>
      <label>최대 크기 (바이트)
        <input type="number" min={1} max={10485760} step={1} placeholder="예: 10485760"
          value={condition.max_bytes ?? ''} onChange={event =>
            onChange({ ...condition, max_bytes: event.target.value ? event.target.valueAsNumber : null })} />
      </label>
    </div>}
    <button type="button" className="submission-secondary" onClick={onRemove}>조건 삭제</button>
  </fieldset>
}

function PlanEditor({ status, plan, setPlan, name, save, cancel, busy, stale, saveBlocked }: {
  status: Status; plan: Plan; setPlan: (plan: Plan) => void; name: (member: string) => string
  save: (event: FormEvent) => void; cancel: () => void; busy: boolean; stale: boolean; saveBlocked: boolean
}) {
  const [suggestion, setSuggestion] = useState('')
  const update = (changes: Partial<Plan>) => setPlan({ ...plan, ...changes, source_verified: false })
  const replaceCondition = (updated: Condition) => update({
    conditions: plan.conditions.map(condition => condition.id === updated.id ? updated : condition),
  })
  return <form className="submission-panel" onSubmit={save}>
    <h2>제출 조건 설정</h2>
    {stale && <p role="alert">저장된 조건이 변경되었습니다. 편집을 닫고 최신 조건에서 다시 시작하세요.</p>}
    <fieldset className="submission-fields" disabled={busy}>
      <legend className="submission-sr">제출 조건과 담당자</legend>
      <label>과제 안내 원문
        <textarea required rows={5} maxLength={20000} value={plan.source}
          onChange={event => { setSuggestion(''); update({ source: event.target.value }) }} />
      </label>
      <div className="submission-actions">
        <button className="submission-secondary" type="button"
          disabled={!plan.source.trim() || plan.conditions.length >= 30}
          onClick={() => {
            const proposed = propose(plan.source)
            const existing = new Set(plan.conditions.map(item => item.label))
            const additions = proposed.conditions.filter(item => !existing.has(item.label))
              .slice(0, 30 - plan.conditions.length)
            update({
              deadline: plan.deadline || proposed.deadline,
              destination: plan.destination || proposed.destination,
              conditions: [...plan.conditions, ...additions.map(addId)],
            })
            setSuggestion(additions.length ? `${additions.length}개 조건을 추가했습니다. 원문과 대조해 수정하세요.`
              : '새로 추가할 조건이 없습니다. 필요한 조건을 직접 추가하세요.')
          }}>원문에서 조건 제안</button>
        <span role="status">{suggestion}</span>
      </div>
      <div className="submission-grid">
        <label>마감 (한국 시간)
          <input required type="datetime-local" value={plan.deadline}
            onChange={event => update({ deadline: event.target.value })} />
        </label>
        <label>제출처
          <input required maxLength={500} value={plan.destination}
            onChange={event => update({ destination: event.target.value })} />
        </label>
        <label>제출 담당자
          <select required value={plan.submitter_id || ''} onChange={event => update({
            submitter_id: event.target.value,
            backup_id: event.target.value === plan.backup_id ? null : plan.backup_id,
          })}>
            <option value="">팀원 선택</option>
            {status.members.map(id => <option key={id} value={id}>{name(id)}</option>)}
          </select>
        </label>
        <label>예비 담당자 (선택)
          <select value={plan.backup_id ?? ''} onChange={event => update({ backup_id: event.target.value || null })}>
            <option value="">지정하지 않음</option>
            {status.members.filter(id => id !== plan.submitter_id).map(id =>
              <option key={id} value={id}>{name(id)}</option>)}
          </select>
        </label>
      </div>
      {plan.conditions.map((condition, index) => <ConditionEditor key={condition.id}
        condition={condition} candidates={status.candidates} number={index + 1}
        onChange={replaceCondition} onRemove={() =>
          update({ conditions: plan.conditions.filter(item => item.id !== condition.id) })} />)}
      <div className="submission-actions">
        <button type="button" className="submission-secondary" disabled={plan.conditions.length >= 30}
          onClick={() => update({ conditions: [...plan.conditions, addId(newCondition('team'))] })}>
          조건 추가
        </button>
      </div>
      <label className="submission-checkbox">
        <input required type="checkbox" checked={plan.source_verified}
          onChange={event => setPlan({ ...plan, source_verified: event.target.checked })} />
        과제 원문과 제출처, 마감 및 조건을 대조해 확인했습니다.
      </label>
      <div className="submission-actions">
        <button type="submit" disabled={saveBlocked || stale || !plan.conditions.length || !plan.source_verified}>조건 저장</button>
        <button type="button" className="submission-secondary" onClick={cancel}>편집 닫기</button>
      </div>
    </fieldset>
  </form>
}

function SubmissionView({ project, memberId, reload }: Props) {
  const api = useMemo(() => submissionApi(project.id), [project.id])
  const [status, setStatus] = useState<Status | null>(null)
  const [editor, setEditor] = useState<{ revision: number; plan: Plan } | null>(null)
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
    if (!editor) return
    void run(async signal => {
      const current = await readStatus(signal)
      if (!current || signal.aborted) return
      if (!current.can_edit || current.revision !== editor.revision) { changed(); return }
      const next = await api.save({ ...editor.plan, deadline: editor.plan.deadline + ':00+09:00' }, editor.revision, signal)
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
  return <section className="submission-page" aria-labelledby="submission-heading">
    <header className="submission-header">
      <div>
        <h1 id="submission-heading">제출 전 체크리스트</h1>
        <p>작업 결과를 확인하고, 실제 제출한 뒤 팀에 제출 기록을 남기세요.</p>
      </div>
      <button type="button" className="submission-secondary" disabled={busy || checking} onClick={refresh}>상태 새로고침</button>
    </header>
    {error && <p className="submission-error" role="alert">{error}</p>}
    {readError && <p className="submission-error" role="alert">{readError}</p>}
    <div role="status" aria-live="polite">{checking && !plan ? '최종본 확인 중…' : busy && !checking ? '처리 중입니다…' : message}</div>
    {status && !checkingAccess && <>
      {plan && <section className="submission-panel" aria-labelledby="submission-summary-heading">
        <div className="submission-header">
          <h2 id="submission-summary-heading">제출 준비</h2>
          <strong aria-live="polite" className={!checking && !stale && status.ready ? 'submission-ready' : ''}>
            {checking ? '최종본 확인 중…' : stale ? '최신 상태 확인 필요' : <>
              {status.ready ? '준비 완료' : '확인 필요'} · {status.checks.filter(check => !check.issue).length}/{status.checks.length}
            </>}
          </strong>
        </div>
        <dl className="submission-details">
          <div><dt>제출처</dt><dd>{plan.destination}</dd></div>
          <div><dt>마감</dt><dd>{koreanTime(plan.deadline)}</dd></div>
          <div><dt>담당자</dt><dd>{name(plan.submitter_id)}{plan.backup_id && ` · 예비 ${name(plan.backup_id)}`}</dd></div>
        </dl>
        {!rolesValid && <p className="submission-error">팀장이 현재 팀원으로 제출 담당자를 다시 지정해야 합니다.</p>}
        <details><summary>확인한 과제 원문 보기</summary><p className="submission-source">{plan.source}</p></details>
      </section>}
      {!plan && <p>{status.can_edit ? '과제 안내를 붙여 넣고 제출 조건을 설정하세요.' : '팀장이 아직 제출 조건을 저장하지 않았습니다.'}</p>}
      {status.can_edit && !editor && <button type="button" disabled={busy}
        onClick={() => setEditor({ revision: status.revision, plan: initialPlan(status) })}>
        {plan ? '제출 조건 편집' : '제출 조건 설정'}
      </button>}
      {status.can_edit && editor && <PlanEditor status={status} plan={editor.plan} busy={busy} name={name}
        stale={editor.revision !== status.revision} setPlan={next => setEditor({ ...editor, plan: next })}
        save={save} saveBlocked={blocked} cancel={() => { setEditor(null); setError('') }} />}
      {plan && <>
        <section className="submission-panel" aria-labelledby="submission-checks-heading">
          <h2 id="submission-checks-heading">조건별 확인</h2>
          <ul className="submission-checks">{plan.conditions.map(condition => {
            const check = status.checks.find(item => item.id === condition.id)
            if (!check) return null
            const candidate = status.candidates.find(item => item.event_id === condition.event_id && item.work_id === condition.work_id)
            return <li key={condition.id}>
              <div>
                <h3>{condition.label}</h3>
                <p>{kinds[condition.kind]} · {check.issue ? '확인 필요' : '확인 완료'}</p>
                {candidate && <p>{candidateName(candidate)}{candidate.size !== null ? ` · ${sizeLabel(candidate.size)}` : ''}</p>}
                {condition.kind === 'file' && <p>{[
                  condition.filename && `이름 ${condition.filename}`,
                  condition.format && `형식 ${condition.format.toUpperCase()}`,
                  condition.max_bytes && `최대 ${sizeLabel(condition.max_bytes)}`,
                ].filter(Boolean).join(' · ')}</p>}
                {check.issue && check.issue !== 'confirmation' && <p>{issueLabels[check.issue] ?? '확인이 필요합니다.'}</p>}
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
            <p className="submission-muted">모든 파일 조건을 통과하면 최대 20개, 합계 50 MiB까지 받을 수 있습니다. ZIP 안의 파일 이름에는 순번이 붙습니다.</p>
          </div>}
        </section>
        <section className="submission-panel" aria-labelledby="submission-report-heading">
          <h2 id="submission-report-heading">제출 기록</h2>
          <p>담당자가 제출처에서 실제로 제출한 뒤 접수번호나 메모를 남깁니다. 제출처의 접수 확인은 해당 서비스에서 확인하세요.</p>
          {status.report && <div className="submission-receipt">
            <strong>{status.report.current ? '현재 조건의 제출 기록' : '이전 조건 또는 결과의 제출 기록'}</strong>
            <p>{name(status.report.actor_id)} · {koreanTime(status.report.created_at)}</p>
            <p className="submission-source">{status.report.note}</p>
          </div>}
          {(status.can_report || note) && <form onSubmit={event => {
            event.preventDefault()
            if (blocked || !status.can_report || noteOutdated) return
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
              <textarea disabled={busy} required maxLength={1000} rows={3} value={note}
                onChange={event => {
                  if (!note) setNoteSnapshot(status.snapshot)
                  setNote(event.target.value)
                }} />
            </label>
            {!status.can_report && note && <p>기록 초안은 남겨 두었어요. 제출 조건을 다시 확인하세요.</p>}
            {status.can_report && noteOutdated && <p>이전 상태에서 쓴 초안이에요. 제출한 결과와 접수번호를 확인하세요.{' '}
              <button type="button" disabled={blocked} onClick={() => setNoteSnapshot(status.snapshot)}>현재 결과에 이 초안 사용</button></p>}
            <button type="submit" disabled={blocked || !status.can_report || noteOutdated || !note.trim()}>제출 완료 기록</button>
          </form>}
        </section>
      </>}
    </>}
  </section>
}

export function SubmissionPage(props: Props) {
  return <SubmissionView key={props.project.id + ':' + props.memberId} {...props} />
}
