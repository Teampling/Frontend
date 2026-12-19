import { useEffect, useRef, useState, type FormEvent } from 'react'
import { localId } from '../data'
import type { Candidate, Condition, Plan, Status } from './api'
import { formats, newCondition, planIssues, sizeInBytes, sizeInput, sizeUnits, submissionConditionLimit,
  type ConditionFields, type Kind, type SizeUnit } from './rules'

export const kinds: Record<Kind, string> = {
  file: '파일 검사', link: '링크 접근 확인', team: '팀원 한 명 확인', individual: '팀원 모두 확인',
}
export const checkGuide: Record<Kind, string> = {
  file: '할 일에 올린 최신 파일의 검토 승인 여부와 파일 형식·이름·용량을 점검해요.',
  link: '최신 링크가 검토 승인을 받으면 올린 사람 외의 팀원이 열어 보고 접근을 확인해요.',
  team: '팀원 한 명이 직접 확인하고 팀을 대표해 저장해요.',
  individual: '팀원 모두가 자기 몫을 마친 뒤 각자 확인을 저장해요.',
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

const cleanPlan = (plan: Plan): Plan => ({
  ...plan,
  source: plan.source.trim() || '완료 점검',
  source_verified: true,
  destination: plan.destination.trim() || '완료',
})

function ConditionEditor({ condition, candidates, number, source, onChange, onRemove }: {
  condition: Condition; candidates: Candidate[]; number: number; source: string
  onChange: (condition: Condition) => void; onRemove: () => void
}) {
  const choices = candidates.filter(candidate => candidate.kind === condition.kind)
  const selected = choices.find(candidate => candidate.event_id === condition.event_id && candidate.work_id === condition.work_id)
  const [limit, setLimit] = useState(() => sizeInput(condition.max_bytes, source))
  const linked = condition.kind === 'file' || condition.kind === 'link'
  const clearable = Boolean(condition.event_id || condition.filename || condition.format || condition.max_bytes !== null)
  const changeLimit = (next: typeof limit) => {
    setLimit(next)
    const bytes = next.amount.trim() ? sizeInBytes(next.amount.trim(), next.unit, next.strict) ?? NaN : null
    onChange({ ...condition, max_bytes: bytes })
  }
  const badLimit = Number.isNaN(condition.max_bytes)
  return <fieldset className="submission-condition">
    <legend>항목 {number}</legend>
    <div className="submission-condition-head">
      <label>확인할 항목
        <input required maxLength={200} placeholder="예: 최종 보고서 PDF" value={condition.label} data-condition-label={condition.id}
          onChange={event => onChange({ ...condition, label: event.target.value })} />
      </label>
      <label>확인 방법
        <select value={condition.kind} onChange={event => {
          if (clearable && !window.confirm('확인 방법을 바꾸면 연결한 결과와 파일 규격이 지워져요. 바꿀까요?')) return
          setLimit(sizeInput(null, source))
          onChange({ ...condition, ...newCondition(event.target.value as Kind, condition.label), work_id: null, event_id: null })
        }}>
          {Object.entries(kinds).map(([kind, label]) => <option key={kind} value={kind}>{label}</option>)}
        </select>
      </label>
      <button type="button" className="submission-secondary" onClick={onRemove}>삭제</button>
    </div>
    {linked && <div className="submission-result">
      <label>할 일 결과 연결 (선택)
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
      {!choices.length && <p className="submission-muted">할 일에 결과를 올리면 여기서 연결할 수 있어요.</p>}
    </div>}
    {condition.kind === 'file' && <div className="submission-file-rule">
      <p className="submission-rule-title">파일 규격 <span>(선택)</span></p>
      <div className="submission-grid">
        <label>파일 형식
          <select value={condition.format ?? ''} onChange={event =>
            onChange({ ...condition, format: (event.target.value || null) as Condition['format'] })}>
            <option value="">모든 형식</option>
            {formats.map(format => <option key={format} value={format}>{format.toUpperCase()}</option>)}
          </select>
        </label>
        <label>파일 이름
          <input placeholder="예: 3조_최종.pdf" maxLength={180} value={condition.filename ?? ''} data-condition-filename={condition.id}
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
        <label>기준
          <select value={limit.strict ? 'strict' : 'inclusive'} onChange={event => changeLimit({ ...limit, strict: event.target.value === 'strict' })}>
            <option value="inclusive">이하</option><option value="strict">미만</option>
          </select>
        </label>
      </div>
      <p className={badLimit ? 'submission-error' : 'submission-muted'} id={`submission-size-${condition.id}`}>
        {badLimit ? '1바이트부터 10 MiB까지 입력할 수 있어요.' : '비워 두면 용량은 확인하지 않아요.'}
      </p>
    </div>}
  </fieldset>
}

function issueSelector(plan: Plan, text: string) {
  const item = /^항목 (\d+):/.exec(text)
  if (item) {
    const condition = plan.conditions[Number(item[1]) - 1]
    const selector = text.includes('파일 이름') || text.includes('파일명') || text.includes('확장자')
      ? `[data-condition-filename="${condition?.id}"]` : `[data-condition-label="${condition?.id}"]`
    return selector
  }
  if (text.includes('마감')) return '#submission-deadline'
  if (text.includes('예비 담당자')) return '#submission-backup'
  if (text.includes('담당자')) return '#submission-owner'
  return '#submission-add-condition'
}

export function PlanEditor({ status, plan, setPlan, name, save, cancel, busy, stale, saveBlocked, focusCondition, draftNote, discardDraft }: {
  status: Status; plan: Plan; setPlan: (plan: Plan) => void; name: (member: string) => string
  save: () => void; cancel: () => void; busy: boolean; stale: boolean; saveBlocked: boolean
  focusCondition: string | null; draftNote?: string; discardDraft?: () => void
}) {
  const [issues, setIssues] = useState<string[]>([])
  const [removed, setRemoved] = useState<{ condition: Condition; index: number }>()
  const form = useRef<HTMLFormElement>(null)
  useEffect(() => {
    if (!focusCondition) return
    const row = [...(form.current?.querySelectorAll<HTMLSelectElement>('[data-condition-result]') ?? [])]
      .find(select => select.dataset.conditionResult === focusCondition)
    if (row) row.focus()
  }, [focusCondition])
  const update = (changes: Partial<Plan>) => {
    setIssues([])
    setPlan({ ...plan, ...changes })
  }
  const replaceCondition = (updated: Condition) => update({
    conditions: plan.conditions.map(condition => condition.id === updated.id ? updated : condition),
  })
  const canAdd = plan.conditions.length < submissionConditionLimit
  function submit(event: FormEvent) {
    event.preventDefault()
    if (busy || stale || saveBlocked) return
    const found = planIssues(cleanPlan(plan), status.members)
    if (found.length) {
      setIssues(found)
      requestAnimationFrame(() => form.current?.querySelector<HTMLElement>(issueSelector(plan, found[0]))?.focus())
      return
    }
    setIssues([])
    save()
  }
  const title = status.plan ? '조건 수정' : '완료 조건 설정'
  return <form className="submission-panel submission-editor" ref={form} noValidate onSubmit={submit}>
    <div className="submission-header">
      <h2>{title}</h2>
      {discardDraft && <button type="button" className="submission-secondary" disabled={busy} onClick={() => {
        if (window.confirm('작성 중인 초안을 버릴까요? 저장된 조건은 그대로예요.')) discardDraft()
      }}>초안 버리기</button>}
    </div>
    {draftNote && <p className="submission-muted" role="status">{draftNote}</p>}
    {stale && <p role="alert">저장된 조건이 바뀌었어요. 편집을 닫고 최신 조건에서 다시 시작해 주세요.</p>}
    <fieldset className="submission-fields" disabled={busy}>
      <legend className="submission-sr">완료 조건</legend>
      <div className="submission-grid">
        <label>완료 마감 (한국 시간)
          <input id="submission-deadline" required type="datetime-local" value={plan.deadline}
            aria-invalid={issues.some(issue => issue.includes('마감')) || undefined}
            onChange={event => update({ deadline: event.target.value })} />
        </label>
        <label>완료 담당자
          <select id="submission-owner" required value={plan.submitter_id} onChange={event => update({
            submitter_id: event.target.value, backup_id: event.target.value === plan.backup_id ? null : plan.backup_id,
          })}>
            <option value="">팀원 선택</option>
            {plan.submitter_id && !status.members.includes(plan.submitter_id) && <option value={plan.submitter_id}>이전 팀원 · 다시 선택 필요</option>}
            {status.members.map(id => <option key={id} value={id}>{name(id)}</option>)}
          </select>
        </label>
        <label>예비 담당자 (선택)
          <select id="submission-backup" value={plan.backup_id ?? ''} onChange={event => update({ backup_id: event.target.value || null })}>
            <option value="">지정하지 않음</option>
            {plan.backup_id && !status.members.includes(plan.backup_id) && <option value={plan.backup_id}>이전 팀원 · 다시 선택 필요</option>}
            {status.members.filter(id => id !== plan.submitter_id).map(id => <option key={id} value={id}>{name(id)}</option>)}
          </select>
        </label>
      </div>
      <div>
        <h3>확인할 항목</h3>
        <p className="submission-muted">결과물이나 확인할 내용을 적고 확인 방법을 골라요.</p>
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
          onClick={() => update({ conditions: [...plan.conditions, addId(newCondition('team'))] })}>항목 추가</button>
        {!canAdd && <p className="submission-muted">항목은 최대 30개까지 추가할 수 있어요.</p>}
      </div>
      {issues.length > 0 && <div className="submission-error" role="alert">
        <p>아래 내용을 고친 뒤 저장해 주세요.</p>
        <ul>{issues.map((issue, index) => <li key={index}>{issue}</li>)}</ul>
      </div>}
      {saveBlocked && !busy && <p className="submission-muted">최신 완료 상태를 불러온 뒤 저장할 수 있어요.</p>}
      <div className="submission-actions">
        <button type="submit" disabled={saveBlocked || stale || busy}>저장</button>
        <button type="button" className="submission-secondary" disabled={busy} onClick={cancel}>취소</button>
      </div>
    </fieldset>
  </form>
}
