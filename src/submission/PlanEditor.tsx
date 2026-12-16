import { useEffect, useRef, useState, type FormEvent } from 'react'
import { localId } from '../data'
import type { Candidate, Condition, Plan, Status } from './api'
import { fileSizeSummary, formats, newCondition, planIssues, propose, sizeInBytes, sizeInput, sizeUnits, submissionConditionLimit,
  type ConditionFields, type Kind, type SizeUnit } from './rules'

export const kinds: Record<Kind, string> = {
  file: '팀 · 파일 검사', link: '팀 · 링크 접근 확인', team: '팀 · 직접 확인', individual: '개인 · 각자 확인',
}
export const issueLabels: Record<string, string> = {
  missing: '연결된 작업 결과가 없습니다.',
  superseded: '연결한 작업 결과가 최신 버전이 아닙니다.',
  review: '선택한 결과에 대한 최신 작업 검토 승인이 필요합니다.',
  format: '첨부파일 형식이 조건과 일치하지 않습니다.',
  filename: '첨부파일 이름이 조건과 일치하지 않습니다.',
  size: '첨부파일이 설정한 용량 제한을 넘었습니다.',
  link: '열 수 있는 HTTP 또는 HTTPS 링크가 필요합니다.',
}

const addId = (fields: ConditionFields): Condition => ({ ...fields, id: localId(), work_id: null, event_id: null })
export const candidateName = (candidate: Candidate) =>
  [candidate.title, candidate.filename ?? '결과 링크', candidate.version && `v${candidate.version}`].filter(Boolean).join(' · ')

function ConditionEditor({ condition, candidates, number, source, focusResult, onChange, onRemove }: {
  condition: Condition; candidates: Candidate[]; number: number; source: string; focusResult: boolean
  onChange: (condition: Condition) => void; onRemove: () => void
}) {
  const choices = candidates.filter(candidate => candidate.kind === condition.kind)
  const selected = choices.find(candidate => candidate.event_id === condition.event_id && candidate.work_id === condition.work_id)
  const [limit, setLimit] = useState(() => sizeInput(condition.max_bytes, source))
  const linked = condition.kind === 'file' || condition.kind === 'link'
  const changeLimit = (next: typeof limit) => {
    setLimit(next)
    const bytes = next.amount.trim() ? sizeInBytes(next.amount.trim(), next.unit, next.strict) ?? NaN : null
    onChange({ ...condition, max_bytes: bytes })
  }
  const badLimit = Number.isNaN(condition.max_bytes)
  return <fieldset className="submission-condition">
    <legend>항목 {number}</legend>
    <div className="submission-grid">
      <label>낼 것 또는 확인할 일
        <input required maxLength={200} value={condition.label}
          onChange={event => onChange({ ...condition, label: event.target.value })} />
      </label>
      <label>확인 방법
        <select value={condition.kind} onChange={event => {
          setLimit(sizeInput(null, source))
          onChange({ ...condition, ...newCondition(event.target.value as Kind, condition.label), work_id: null, event_id: null })
        }}>
          {Object.entries(kinds).map(([kind, label]) => <option key={kind} value={kind}>{label}</option>)}
        </select>
      </label>
    </div>
    {linked && <details className="submission-extra" open={focusResult || undefined}>
      <summary>작업 결과 연결 (선택){condition.event_id && ` · ${selected ? candidateName(selected) : '최신 결과 선택 필요'}`}</summary>
      <label>연결할 작업 결과
        <select data-condition-result={condition.id} value={condition.event_id ?? ''} onChange={event => {
          const candidate = choices.find(item => item.event_id === event.target.value)
          onChange({ ...condition, event_id: candidate?.event_id ?? null, work_id: candidate?.work_id ?? null })
        }}>
          <option value="">나중에 연결</option>
          {!selected && condition.event_id && <option value={condition.event_id}>기존 연결 · 최신 결과 선택 필요</option>}
          {choices.map(candidate => <option key={candidate.event_id} value={candidate.event_id}>{candidateName(candidate)}</option>)}
        </select>
      </label>
      {selected?.issue && <p className="submission-muted">{issueLabels[selected.issue]}</p>}
      {!choices.length && <p className="submission-muted">아직 연결할 결과가 없습니다. 조건을 먼저 저장할 수 있습니다.</p>}
    </details>}
    {condition.kind === 'file' && <details className="submission-extra">
      <summary>파일 규격 (선택){condition.format && ` · ${condition.format.toUpperCase()}`}{condition.max_bytes !== null && !badLimit && ` · ${limit.amount.trim()} ${limit.unit} ${limit.strict ? '미만' : '이하'}`}</summary>
      <div className="submission-grid">
        <label>파일 형식
          <select value={condition.format ?? ''} onChange={event =>
            onChange({ ...condition, format: (event.target.value || null) as Condition['format'] })}>
            <option value="">앱 첨부 지원 형식 모두</option>
            {formats.map(format => <option key={format} value={format}>{format.toUpperCase()}</option>)}
          </select>
        </label>
        <label>정확한 파일 이름
          <input placeholder="예: 3조_최종.pdf" maxLength={180} value={condition.filename ?? ''}
            onChange={event => onChange({ ...condition, filename: event.target.value || null })} />
        </label>
      </div>
      <div className="submission-size">
        <label>용량 제한
          <input inputMode="decimal" maxLength={40} placeholder="예: 5" value={limit.amount}
            aria-invalid={badLimit || undefined} aria-describedby={`submission-size-${condition.id}`}
            onChange={event => changeLimit({ ...limit, amount: event.target.value })} />
        </label>
        <label>단위
          <select value={limit.unit} onChange={event => changeLimit({ ...limit, unit: event.target.value as SizeUnit })}>
            {(Object.keys(sizeUnits) as SizeUnit[]).map(unit => <option key={unit}>{unit}</option>)}
          </select>
        </label>
        <label>범위
          <select value={limit.strict ? 'strict' : 'inclusive'} onChange={event => changeLimit({ ...limit, strict: event.target.value === 'strict' })}>
            <option value="inclusive">이하</option><option value="strict">미만</option>
          </select>
        </label>
      </div>
      <p className={badLimit ? 'submission-error' : 'submission-muted'} id={`submission-size-${condition.id}`}>
        {badLimit ? '검사할 수 있는 용량을 입력하세요 (1바이트~10 MiB).' : '수업 안내에 나온 단위를 선택하세요. 1 MB는 1,000,000바이트, 1 MiB는 1,048,576바이트입니다.'}
      </p>
    </details>}
    <button type="button" className="submission-secondary" onClick={onRemove}>항목 삭제</button>
  </fieldset>
}

const steps = ['원문 확인', '낼 것과 담당', '마지막 점검'] as const
export function PlanEditor({ status, plan, setPlan, name, save, cancel, busy, stale, saveBlocked, focusCondition }: {
  status: Status; plan: Plan; setPlan: (plan: Plan) => void; name: (member: string) => string
  save: (event: FormEvent) => void; cancel: () => void; busy: boolean; stale: boolean; saveBlocked: boolean
  focusCondition: string | null
}) {
  const [step, setStep] = useState(focusCondition ? 1 : 0)
  const [draft, setDraft] = useState<{ result: ReturnType<typeof propose>; excluded: Set<string>; applied: Set<string> } | null>(null)
  const [suggestion, setSuggestion] = useState('')
  const form = useRef<HTMLFormElement>(null)
  const stepHeading = useRef<HTMLHeadingElement>(null)
  useEffect(() => {
    const row = focusCondition && [...(form.current?.querySelectorAll<HTMLSelectElement>('[data-condition-result]') ?? [])]
      .find(select => select.dataset.conditionResult === focusCondition)
    if (!row) { stepHeading.current?.focus(); return }
    row.focus()
  }, [focusCondition])
  const go = (next: number) => {
    setStep(next)
    requestAnimationFrame(() => stepHeading.current?.focus())
  }
  const update = (changes: Partial<Plan>) => setPlan({ ...plan, ...changes, source_verified: false })
  const replaceCondition = (updated: Condition) => update({
    conditions: plan.conditions.map(condition => condition.id === updated.id ? updated : condition),
  })
  const issues = step === 2 ? planIssues(plan, status.members) : []
  const result = draft?.result
  const choices = result ? [
    ...(result.deadline ? [{ key: 'deadline', text: `과제 마감: ${result.deadline.replace('T', ' ')} (한국 시간)`, source: result.deadlineSource, exists: Boolean(plan.deadline) }] : []),
    ...(result.destination ? [{ key: 'destination', text: `제출처: ${result.destination}`, source: result.destinationSource, exists: Boolean(plan.destination.trim()) }] : []),
    ...result.conditions.map((condition, index) => ({ key: `${index}`,
      text: `${condition.label} · ${kinds[condition.kind]}${condition.max_bytes ? ` · ${fileSizeSummary(null, condition.max_bytes, plan.source)}` : ''}`,
      ...result.evidence[index], exists: plan.conditions.some(item => item.kind === condition.kind && item.label.trim() === condition.label),
    })),
  ] : []
  const selected = choices.filter(item => !item.exists && !draft?.applied.has(item.key) && !draft?.excluded.has(item.key))
  const canAdd = plan.conditions.length < submissionConditionLimit
  const canApply = selected.some(item => canAdd || item.key === 'deadline' || item.key === 'destination')
  return <form className="submission-panel" ref={form} noValidate onSubmit={event => {
    event.preventDefault()
    if (step === 2 && !issues.length && plan.source_verified && !busy && !stale && !saveBlocked) save(event)
  }}>
    <div className="submission-header">
      <h2>제출 조건 설정</h2>
      <button type="button" className="submission-secondary" disabled={busy} onClick={cancel}>편집 닫기</button>
    </div>
    <ol className="submission-steps" aria-label="제출 조건 설정 단계">{steps.map((label, index) =>
      <li key={label} aria-current={step === index ? 'step' : undefined}>{label}</li>)}</ol>
    <h3 tabIndex={-1} ref={stepHeading}>{step + 1}. {steps[step]}</h3>
    {stale && <p role="alert">저장된 조건이 변경되었습니다. 편집을 닫고 최신 조건에서 다시 시작하세요.</p>}
    <fieldset className="submission-fields" disabled={busy}>
      <legend className="submission-sr">제출 조건과 담당자</legend>
      <div className="submission-step" hidden={step !== 0}>
        <label>과제 안내 원문
          <textarea required rows={4} maxLength={20000} value={plan.source}
            onChange={event => { setDraft(null); setSuggestion(''); update({ source: event.target.value }) }} />
        </label>
        <p className="submission-muted">원문을 붙여 넣으면 초안을 제안합니다. 제안을 쓰지 않고 다음 단계에서 직접 입력해도 됩니다.</p>
        <div className="submission-actions">
          <button className="submission-secondary" type="button" disabled={!plan.source.trim()}
            onClick={() => {
              setDraft({ result: propose(plan.source), excluded: new Set(), applied: draft?.applied ?? new Set() })
              setSuggestion('제안할 내용을 찾았습니다. 원문과 비교하고 옮길 항목만 선택하세요.')
            }}>원문에서 조건 제안</button>
        </div>
        {suggestion && <p role="status">{suggestion}</p>}
        {draft && <div className="submission-suggestions" aria-label="원문에서 찾은 제안">
          {choices.length > 0 && <ul>{choices.map(item => <li key={item.key}>
            <label className="submission-checkbox">
              <input type="checkbox" disabled={item.exists || draft.applied.has(item.key) || !canAdd && /^\d+$/.test(item.key)}
                checked={!item.exists && !draft.excluded.has(item.key) && !draft.applied.has(item.key)} onChange={event => {
                  const excluded = new Set(draft.excluded)
                  if (event.target.checked) excluded.delete(item.key); else excluded.add(item.key)
                  setDraft({ ...draft, excluded })
                }} />
              <span>{item.text}{item.exists || draft.applied.has(item.key) ? ' · 입력한 내용 유지' : ''}</span>
            </label>
            <p className="submission-quote">원문: {item.source}</p>
            {'note' in item && item.note && <p className="submission-muted">{item.note}</p>}
          </li>)}</ul>}
          {draft.result.notices.length > 0 && <div>
            <h4>직접 확인할 내용</h4>
            <ul>{draft.result.notices.map((notice, index) => <li key={index}>
              <p>{notice.note}</p>{notice.source && <p className="submission-quote">원문: {notice.source}</p>}
            </li>)}</ul>
          </div>}
          <button type="button" className="submission-secondary" disabled={!canApply} onClick={() => {
            const keys = new Set(selected.map(item => item.key))
            const indices = [...keys].filter(key => /^\d+$/.test(key)).slice(0, submissionConditionLimit - plan.conditions.length)
            update({
              deadline: keys.has('deadline') ? draft.result.deadline : plan.deadline,
              destination: keys.has('destination') ? draft.result.destination : plan.destination,
              conditions: [...plan.conditions, ...indices.map(key => addId(draft.result.conditions[Number(key)]))],
            })
            const moved = [...indices, ...['deadline', 'destination'].filter(key => keys.has(key))]
            setDraft({ ...draft, applied: new Set([...draft.applied, ...moved]) })
            setSuggestion(`${moved.length}개 제안을 초안에 옮겼습니다. 다음 단계에서 수정할 수 있습니다.${indices.length < [...keys].filter(key => /^\d+$/.test(key)).length ? ' 최대 30개까지 추가할 수 있습니다.' : ''}`)
          }}>제안한 항목 추가</button>
        </div>}
      </div>
      <div className="submission-step" hidden={step !== 1}>
        <div className="submission-grid">
          <label>과제 마감 (한국 시간)
            <input required type="datetime-local" value={plan.deadline}
              onChange={event => update({ deadline: event.target.value })} />
          </label>
          <label>제출처
            <input id="submission-destination" required maxLength={500} placeholder="예: LMS 과제함" value={plan.destination}
              onChange={event => update({ destination: event.target.value })} />
          </label>
          <label>제출 담당자
            <select id="submission-owner" required value={plan.submitter_id} onChange={event => update({
              submitter_id: event.target.value, backup_id: event.target.value === plan.backup_id ? null : plan.backup_id,
            })}>
              <option value="">팀원 선택</option>
              {plan.submitter_id && !status.members.includes(plan.submitter_id) && <option value={plan.submitter_id}>이전 팀원 · 다시 선택 필요</option>}
              {status.members.map(id => <option key={id} value={id}>{name(id)}</option>)}
            </select>
          </label>
        </div>
        <details className="submission-extra" open={plan.backup_id && !status.members.includes(plan.backup_id) ? true : undefined}>
          <summary>예비 담당자 (선택){plan.backup_id && ` · ${name(plan.backup_id)}`}</summary>
          <label>예비 담당자 선택
            <select value={plan.backup_id ?? ''} onChange={event => update({ backup_id: event.target.value || null })}>
              <option value="">지정하지 않음</option>
              {plan.backup_id && !status.members.includes(plan.backup_id) && <option value={plan.backup_id}>이전 팀원 · 다시 선택 필요</option>}
              {status.members.filter(id => id !== plan.submitter_id).map(id => <option key={id} value={id}>{name(id)}</option>)}
            </select>
          </label>
        </details>
        {plan.conditions.map((condition, index) => <ConditionEditor key={condition.id}
          condition={condition} candidates={status.candidates} number={index + 1} source={plan.source} focusResult={focusCondition === condition.id}
          onChange={replaceCondition} onRemove={() => update({ conditions: plan.conditions.filter(item => item.id !== condition.id) })} />)}
        <div className="submission-actions">
          <button type="button" className="submission-secondary" disabled={!canAdd}
            onClick={() => update({ conditions: [...plan.conditions, addId(newCondition('team'))] })}>직접 항목 추가</button>
          {!canAdd && <p className="submission-muted">항목은 최대 30개까지 추가할 수 있습니다.</p>}
        </div>
      </div>
      {step === 2 && <div className="submission-step">
        <p><strong>{plan.deadline.replace('T', ' ') || '마감 미입력'}</strong> (한국 시간) · {plan.destination.trim() || '제출처 미입력'} · {plan.submitter_id ? name(plan.submitter_id) : '담당자 미선택'}{plan.backup_id && ` · 예비 ${name(plan.backup_id)}`}</p>
        {plan.conditions.length > 0 && <ul>{plan.conditions.map(item => {
          const candidate = status.candidates.find(candidate => candidate.work_id === item.work_id && candidate.event_id === item.event_id)
          const details = [item.format?.toUpperCase(), item.filename && item.filename !== item.label && `이름 ${item.filename}`,
            item.max_bytes !== null && Number.isFinite(item.max_bytes) && fileSizeSummary(null, item.max_bytes, plan.source),
            candidate ? candidateName(candidate) : item.event_id ? '연결한 결과가 최신이 아님' : (item.kind === 'file' || item.kind === 'link') && '결과는 나중에 연결']
          return <li key={item.id}>{[item.label || '이름 없는 항목', kinds[item.kind], ...details].filter(Boolean).join(' · ')}</li>
        })}</ul>}
        {plan.source.trim() && <details><summary>과제 안내 원문과 대조</summary><p className="submission-source">{plan.source}</p></details>}
        {issues.length > 0 && <div className="submission-error" role="status">
          <p>이전 단계에서 아래 내용을 확인한 뒤 저장하세요.</p>
          <ul>{issues.map((issue, index) => <li key={index}>{issue}</li>)}</ul>
        </div>}
        <label className="submission-checkbox">
          <input type="checkbox" checked={plan.source_verified} disabled={issues.length > 0}
            onChange={event => setPlan({ ...plan, source_verified: event.target.checked })} />
          과제 원문과 마감, 제출처, 낼 것과 담당자를 대조했습니다.
        </label>
        {saveBlocked && !busy && <p className="submission-muted">최신 제출 상태를 불러온 뒤 저장할 수 있습니다.</p>}
      </div>}
      <div className="submission-actions">
        {step > 0 && <button type="button" className="submission-secondary" onClick={() => go(step - 1)}>이전</button>}
        {step < 2 && <button type="button" onClick={() => go(step + 1)}>다음: {steps[step + 1]}</button>}
        {step === 2 && <button type="submit" disabled={saveBlocked || stale || issues.length > 0 || !plan.source_verified}>조건 저장</button>}
      </div>
    </fieldset>
  </form>
}
