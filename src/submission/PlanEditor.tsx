import { useEffect, useRef, useState, type FormEvent } from 'react'
import { localId } from '../data'
import { formatKoreanDate } from '../tasks/taskDates'
import type { Candidate, Condition, Plan, Status } from './api'
import { fileSizeSummary, formats, newCondition, planIssues, propose, sizeInBytes, sizeInput, sizeUnits, submissionConditionLimit,
  type ConditionFields, type Kind, type SizeUnit } from './rules'

export const kinds: Record<Kind, string> = {
  file: '팀 · 파일 검사', link: '팀 · 링크 접근 확인', team: '팀 · 직접 확인', individual: '개인 · 각자 확인',
}
export const checkGuide: Record<Kind, string> = {
  file: '할 일에 올린 최신 파일의 검토 승인 여부와 파일 형식·이름·용량을 점검해요.',
  link: '최신 링크가 검토 승인을 받으면 올린 사람 외의 팀원이 열어 보고 접근을 확인해요.',
  team: '팀원 한 명이 직접 확인하고 팀을 대표해 저장해요.',
  individual: '팀원 모두가 자기 몫을 마친 뒤 각자 확인을 저장해요.',
}
const examples: Record<Kind, string> = {
  file: '최종 보고서 PDF 5 MB 이하', link: '발표 영상 공유 링크',
  team: '표지에 팀원 이름이 모두 있는지 확인', individual: '개인 소감문 제출',
}
export const issueLabels: Record<string, string> = {
  missing: '연결된 작업 결과가 없어요.',
  superseded: '연결한 작업 결과가 최신 버전이 아니에요.',
  review: '할 일에서 최신 결과의 검토를 요청하고 검토 담당자의 승인을 받아 주세요.',
  format: '첨부파일 형식이 조건과 일치하지 않아요.',
  filename: '첨부파일 이름이 조건과 일치하지 않아요.',
  size: '첨부파일이 설정한 용량 제한을 넘었어요.',
  link: '열 수 있는 HTTP 또는 HTTPS 링크가 필요해요.',
}

const addId = (fields: ConditionFields): Condition => ({ ...fields, id: localId(), work_id: null, event_id: null })
export const candidateName = (candidate: Candidate) =>
  [candidate.title, candidate.filename ?? '결과 링크', candidate.version && `v${candidate.version}`].filter(Boolean).join(' · ')

function ConditionEditor({ condition, candidates, number, source, onChange, onRemove }: {
  condition: Condition; candidates: Candidate[]; number: number; source: string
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
        <input required maxLength={200} value={condition.label} data-condition-label={condition.id}
          onChange={event => onChange({ ...condition, label: event.target.value })} />
        <small className="submission-count">{condition.label.length}/200자</small>
      </label>
      <label>확인 방법
        <select aria-describedby={`method-${condition.id}`} value={condition.kind} onChange={event => {
          const clears = condition.event_id || condition.filename || condition.format || condition.max_bytes !== null
          if (clears && !window.confirm('확인 방법을 바꾸면 연결한 결과와 파일 규격이 지워져요. 바꿀까요?')) return
          setLimit(sizeInput(null, source))
          onChange({ ...condition, ...newCondition(event.target.value as Kind, condition.label), work_id: null, event_id: null })
        }}>
          {Object.entries(kinds).map(([kind, label]) => <option key={kind} value={kind}>{label}</option>)}
        </select>
      </label>
    </div>
    <p className="submission-hint" id={`method-${condition.id}`}>
      {checkGuide[condition.kind]} <span>예: {examples[condition.kind]}</span>
    </p>
    {linked && <div className="submission-result">
      <label>할 일에서 최신 결과 연결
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
      {!choices.length && <p className="submission-muted">조건을 먼저 저장해도 돼요. 팀원이 할 일에 결과를 올리면 팀장이 여기서 연결해요.</p>}
    </div>}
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
          <input placeholder="예: 3조_최종.pdf" maxLength={180} value={condition.filename ?? ''} data-condition-filename={condition.id}
            onChange={event => onChange({ ...condition, filename: event.target.value || null })} />
          <small className="submission-count">{(condition.filename ?? '').length}/180자</small>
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
        {badLimit ? '검사할 수 있는 용량을 입력해 주세요 (최대 10 MiB).' : '과제 안내에 적힌 단위 그대로 선택해 주세요.'}
      </p>
    </details>}
    <button type="button" className="submission-secondary" onClick={onRemove}>항목 삭제</button>
  </fieldset>
}

const steps = ['원문 확인', '낼 것과 담당', '마지막 점검'] as const
type StepIssue = { text: string; step: number; selector: string }

export function PlanEditor({ status, plan, setPlan, name, save, cancel, busy, stale, saveBlocked, focusCondition, draftNote, discardDraft }: {
  status: Status; plan: Plan; setPlan: (plan: Plan) => void; name: (member: string) => string
  save: (event: FormEvent) => void; cancel: () => void; busy: boolean; stale: boolean; saveBlocked: boolean
  focusCondition: string | null; draftNote?: string; discardDraft?: () => void
}) {
  const [step, setStep] = useState(focusCondition ? 1 : 0)
  const [draft, setDraft] = useState<{ result: ReturnType<typeof propose>; excluded: Set<string>; applied: Set<string> } | null>(null)
  const [suggestion, setSuggestion] = useState('')
  const [stepIssues, setStepIssues] = useState<StepIssue[]>([])
  const [removed, setRemoved] = useState<{ condition: Condition; index: number }>()
  const [pendingFocus, setPendingFocus] = useState<string>()
  const form = useRef<HTMLFormElement>(null)
  const stepHeading = useRef<HTMLHeadingElement>(null)
  useEffect(() => {
    const row = focusCondition && [...(form.current?.querySelectorAll<HTMLSelectElement>('[data-condition-result]') ?? [])]
      .find(select => select.dataset.conditionResult === focusCondition)
    if (!row) { stepHeading.current?.focus(); return }
    row.focus()
  }, [focusCondition])
  const go = (next: number) => {
    setStepIssues([])
    setStep(next)
    requestAnimationFrame(() => stepHeading.current?.focus())
  }
  const update = (changes: Partial<Plan>) => {
    setStepIssues([])
    setPlan({ ...plan, ...changes, source_verified: false })
  }
  // Map each validation message to the field that fixes it, so an error
  // click lands on the input instead of leaving the user to hunt for it.
  function issueTarget(text: string): StepIssue {
    const item = /^항목 (\d+):/.exec(text)
    if (item) {
      const condition = plan.conditions[Number(item[1]) - 1]
      const selector = text.includes('파일 이름') || text.includes('파일명') || text.includes('확장자')
        ? `[data-condition-filename="${condition?.id}"]` : `[data-condition-label="${condition?.id}"]`
      return { text, step: 1, selector }
    }
    if (text.includes('원문')) return { text, step: 0, selector: '#submission-source' }
    if (text.includes('마감')) return { text, step: 1, selector: '#submission-deadline' }
    if (text.includes('제출처')) return { text, step: 1, selector: '#submission-destination' }
    if (text.includes('담당자')) return { text, step: 1, selector: '#submission-owner' }
    return { text, step: 1, selector: '#submission-add-condition' }
  }
  function validateStep(current: number): StepIssue[] {
    const all = planIssues(plan, status.members).map(issueTarget)
    return current === 0 ? all.filter(issue => issue.step === 0) : all.filter(issue => issue.step === 1)
  }
  function next() {
    const found = validateStep(step)
    if (found.length) {
      setStepIssues(found)
      setPendingFocus(found[0].selector)
      return
    }
    go(step + 1)
  }
  function jumpTo(issue: StepIssue) {
    setStep(issue.step)
    setPendingFocus(issue.selector)
  }
  useEffect(() => {
    if (!pendingFocus) return
    const target = form.current?.querySelector<HTMLElement>(pendingFocus)
    if (target) {
      const details = target.closest('details')
      if (details) details.open = true
      target.focus({ preventScroll: true })
      target.scrollIntoView({ block: 'center', inline: 'nearest' })
      setPendingFocus(undefined)
    }
  }, [pendingFocus, step])
  const replaceCondition = (updated: Condition) => update({
    conditions: plan.conditions.map(condition => condition.id === updated.id ? updated : condition),
  })
  const issues = step === 2 ? planIssues(plan, status.members).map(issueTarget) : []
  const result = draft?.result
  const choices = result ? [
    ...(result.deadline ? [{ key: 'deadline', text: `과제 마감: ${formatKoreanDate(result.deadline, { time: true })} (한국 시간)`, source: result.deadlineSource, exists: Boolean(plan.deadline) }] : []),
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
      <div className="submission-actions">
        {discardDraft && <button type="button" className="submission-secondary" disabled={busy} onClick={() => {
          if (window.confirm('작성 중인 초안을 버릴까요? 저장된 조건은 그대로예요.')) discardDraft()
        }}>초안 버리기</button>}
        <button type="button" className="submission-secondary" disabled={busy} onClick={cancel}>편집 닫기</button>
      </div>
    </div>
    {draftNote && <p className="submission-muted" role="status">{draftNote}</p>}
    <ol className="submission-steps" aria-label="제출 조건 설정 단계">{steps.map((label, index) =>
      <li key={label} aria-current={step === index ? 'step' : undefined}>{index < step
        ? <button type="button" className="submission-step-link" onClick={() => go(index)}>{label}</button> : label}</li>)}</ol>
    <h3 tabIndex={-1} ref={stepHeading}>{step + 1}. {steps[step]}</h3>
    {stale && <p role="alert">저장된 조건이 바뀌었어요. 편집을 닫고 최신 조건에서 다시 시작해 주세요.</p>}
    <fieldset className="submission-fields" disabled={busy}>
      <legend className="submission-sr">제출 조건과 담당자</legend>
      <div className="submission-step" hidden={step !== 0}>
        <p>학교 과제 공지에서 마감과 제출 방법이 적힌 부분을 복사해 붙여 넣어 주세요.</p>
        <label>과제 안내 원문 (필수)
          <textarea id="submission-source" required rows={4} placeholder="예: 6월 10일 18시까지 LMS 과제함에 팀별 보고서 PDF 제출" maxLength={20000} value={plan.source}
            aria-invalid={stepIssues.some(issue => issue.selector === '#submission-source') || undefined}
            onChange={event => { setDraft(null); setSuggestion(''); update({ source: event.target.value }) }} />
          <small className="submission-count">{plan.source.length}/20000자</small>
        </label>
        <p className="submission-muted">원문은 꼭 필요해요. 아래 버튼으로 조건을 찾거나 다음 단계에서 직접 입력하세요.</p>
        <div className="submission-actions">
          <button className="submission-secondary" type="button" disabled={!plan.source.trim()}
            onClick={() => {
              setDraft({ result: propose(plan.source), excluded: new Set(), applied: draft?.applied ?? new Set() })
              setSuggestion('제안할 내용을 찾았어요. 원문과 비교하고 옮길 항목만 선택해 주세요.')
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
            setSuggestion(`${moved.length}개 제안을 초안에 옮겼어요. 다음 단계에서 수정할 수 있어요.${indices.length < [...keys].filter(key => /^\d+$/.test(key)).length ? ' 최대 30개까지 추가할 수 있어요.' : ''}`)
          }}>제안한 항목 추가</button>
        </div>}
      </div>
      <div className="submission-step" hidden={step !== 1}>
        <div className="submission-grid">
          <label>과제 마감 (한국 시간)
            <input id="submission-deadline" required type="datetime-local" value={plan.deadline}
              onChange={event => update({ deadline: event.target.value })} />
          </label>
          <label>제출처
            <input id="submission-destination" required maxLength={500} placeholder="예: LMS 과제함" value={plan.destination}
              onChange={event => update({ destination: event.target.value })} />
            <small className="submission-count">{plan.destination.length}/500자</small>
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
        <div>
          <h3>제출 전 확인할 항목</h3>
          <p className="submission-muted">낼 파일이나 확인할 일을 하나씩 적고 확인 방법을 고르세요.</p>
        </div>
        {plan.conditions.map((condition, index) => <ConditionEditor key={condition.id}
          condition={condition} candidates={status.candidates} number={index + 1} source={plan.source}
          onChange={replaceCondition} onRemove={() => {
            setRemoved({ condition, index })
            update({ conditions: plan.conditions.filter(item => item.id !== condition.id) })
          }} />)}
        {removed && <p role="status">항목 {removed.index + 1} ‘{removed.condition.label || '이름 없는 항목'}’을 삭제했어요.{' '}
          <button type="button" className="submission-secondary" onClick={() => {
            const conditions = [...plan.conditions]
            conditions.splice(Math.min(removed.index, conditions.length), 0, removed.condition)
            setRemoved(undefined)
            update({ conditions })
          }}>되돌리기</button></p>}
        <div className="submission-actions">
          <button type="button" id="submission-add-condition" className="submission-secondary" disabled={!canAdd}
            onClick={() => update({ conditions: [...plan.conditions, addId(newCondition('team'))] })}>직접 항목 추가</button>
          {!canAdd && <p className="submission-muted">항목은 최대 30개까지 추가할 수 있어요.</p>}
        </div>
      </div>
      {step === 2 && <div className="submission-step">
        <p><strong>{plan.deadline ? formatKoreanDate(plan.deadline, { time: true }) : '마감 미입력'}</strong> (한국 시간) · {plan.destination.trim() || '제출처 미입력'} · {plan.submitter_id ? name(plan.submitter_id) : '담당자 미선택'}{plan.backup_id && ` · 예비 ${name(plan.backup_id)}`}</p>
        {plan.conditions.length > 0 && <ul>{plan.conditions.map(item => {
          const candidate = status.candidates.find(candidate => candidate.work_id === item.work_id && candidate.event_id === item.event_id)
          const details = [item.format?.toUpperCase(), item.filename && item.filename !== item.label && `이름 ${item.filename}`,
            item.max_bytes !== null && Number.isFinite(item.max_bytes) && fileSizeSummary(null, item.max_bytes, plan.source),
            candidate ? candidateName(candidate) : item.event_id ? '연결한 결과가 최신이 아님' : (item.kind === 'file' || item.kind === 'link') && '결과는 나중에 연결']
          return <li key={item.id}>{[item.label || '이름 없는 항목', kinds[item.kind], ...details].filter(Boolean).join(' · ')}</li>
        })}</ul>}
        {plan.source.trim() && <div><h4>과제 안내 원문</h4><p className="submission-source" role="region" aria-label="과제 안내 원문" tabIndex={0}>{plan.source}</p></div>}
        {issues.length > 0 && <div className="submission-error" role="alert">
          <p>아래 내용을 고친 뒤 저장해 주세요. 누르면 해당 입력으로 이동해요.</p>
          <ul>{issues.map((issue, index) => <li key={index}>
            <button type="button" className="submission-issue-link" onClick={() => jumpTo(issue)}>{issue.text}</button>
          </li>)}</ul>
        </div>}
        <label className="submission-checkbox">
          <input type="checkbox" checked={plan.source_verified} disabled={issues.length > 0}
            onChange={event => setPlan({ ...plan, source_verified: event.target.checked })} />
          과제 원문과 마감, 제출처, 낼 것과 담당자를 대조했어요.
        </label>
        {saveBlocked && !busy && <p className="submission-muted">최신 제출 상태를 불러온 뒤 저장할 수 있어요.</p>}
      </div>}
      {stepIssues.length > 0 && <div className="submission-error" role="alert">
        <p>다음 단계로 가기 전에 아래 내용을 확인해 주세요.</p>
        <ul>{stepIssues.map((issue, index) => <li key={index}>
          <button type="button" className="submission-issue-link" onClick={() => jumpTo(issue)}>{issue.text}</button>
        </li>)}</ul>
      </div>}
      <div className="submission-actions">
        {step > 0 && <button type="button" className="submission-secondary" onClick={() => go(step - 1)}>이전</button>}
        {step < 2 && <button type="button" onClick={next}>다음: {steps[step + 1]}</button>}
        {step === 2 && <button type="submit" disabled={saveBlocked || stale || issues.length > 0 || !plan.source_verified}>조건 저장</button>}
      </div>
    </fieldset>
  </form>
}
