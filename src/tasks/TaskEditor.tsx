import { useEffect, useId, useLayoutEffect, useRef, useState } from 'react'
import { apiRequest } from '../api/client'
import { deleteWork, savePlan, updateWork, type TaskPlan } from '../api/work'
import { useAuth } from '../app/AuthProvider'
import type { Project, Task } from '../data'
import { dateRangeReversed } from '../shared/dates'
import { projectMembers } from '../shared/project'
import { useListState } from '../shared/storage'
import { SearchField, searchMatches } from '../shared/ui/ListControls'
import { memberLabel } from './model'
import { shiftDay, teamDay, teamTime, timedDateChanges, timedEnd, type TimedPlan } from './taskDates'

type Draft = TaskPlan & TimedPlan
type Field = 'title' | 'detail' | 'start' | 'due' | 'startTime' | 'dueTime'
type FormError = { message: string; field?: Field }

type Props = {
  project: Project; task?: Task; onSaved: () => Promise<void>; onClose: () => void; onDeleted?: () => Promise<void>
  initial?: { title: string; detail: string; source_message_id?: Task['source_message_id'] }
}

export function TaskEditor(props: Props) {
  const id = useAuth().member?.id ?? ''
  const scope = `plan-${id}/${props.project.id}/${props.task?.id ?? 'new'}/${props.initial?.source_message_id ?? ''}`
  return <PlanForm key={scope} {...props} scope={scope} memberId={id} />
}

function PlanForm({ project, task, initial, onClose, onSaved, onDeleted, scope, memberId }: Props & { scope: string; memberId: string }) {
  const [draft, store] = useListState<Draft | null>(scope, null)
  const [query, setQuery] = useState('')
  const [error, setError] = useState<FormError>()
  const [keyboard, setKeyboard] = useState(false)
  const [loadedStart, setLoadedStart] = useState<string>()
  const form = useRef<HTMLFormElement>(null)
  const errorText = useRef<HTMLParagraphElement>(null)
  const errorId = useId()
  const [pending, setPending] = useState(false)
  const lock = useRef(false)
  const titleInput = useRef<HTMLInputElement>(null)
  const today = teamDay()
  const end = task && timedEnd(task)
  const workId = task?.id
  const originalStart = (task as (Task & { start_at?: string }) | undefined)?.start_at
  const startAt = originalStart || loadedStart
  const snapshot: Draft = {
    title: task?.title ?? initial?.title ?? '', detail: task?.detail ?? initial?.detail ?? '',
    ids: task?.assignee_ids ?? [], start: task?.start_date || today, due: task?.due ?? '',
    startTime: startAt ? teamTime(startAt) : undefined, dueTime: end ? teamTime(end) : undefined,
  }
  const { startTime, dueTime, ...datePlan } = snapshot
  const plan = {
    ...datePlan, ...draft,
    startTime: draft?.startTime ?? startTime, dueTime: draft?.dueTime ?? dueTime,
  }
  const dates = task && end ? timedDateChanges({ ...task, start_at: startAt }, plan) : {}
  const startInstant = dates.start_date || startAt
  const endInstant = dates.end_date || end
  const reversed = dateRangeReversed(plan.start, plan.due) ||
    Boolean(end && startInstant && endInstant && Date.parse(startInstant) > Date.parse(endInstant))

  useEffect(() => {
    if (!end || originalStart || !workId) return
    const request = new AbortController()
    apiRequest<{ start_date: string }>(`/project/${project.id}/work/${workId}`, { signal: request.signal })
      .then(value => {
        if (!request.signal.aborted && value.start_date.includes('T') && Number.isFinite(Date.parse(value.start_date))) {
          setLoadedStart(value.start_date)
        }
      }, () => { /* Save retries the read if the start date changed. */ })
    return () => request.abort()
  }, [end, originalStart, project.id, workId])

  useEffect(() => {
    if (window.matchMedia('(pointer: fine)').matches) titleInput.current?.focus()
    const viewport = window.visualViewport
    if (!viewport) return
    const resize = () => {
      const open = viewport.scale === 1 && window.innerHeight - viewport.height > 120
      setKeyboard(open)
      const active = document.activeElement
      if (open && form.current?.contains(active) && active?.getAttribute('aria-invalid') === 'true') {
        active.scrollIntoView({ block: 'center', inline: 'nearest' })
      }
    }
    resize()
    viewport.addEventListener('resize', resize)
    return () => viewport.removeEventListener('resize', resize)
  }, [])

  useLayoutEffect(() => {
    if (!error || pending) return
    const control = error.field ? form.current?.elements.namedItem(error.field) : errorText.current
    if (control instanceof HTMLElement) {
      control.focus({ preventScroll: true })
      control.scrollIntoView({ block: 'center', inline: 'nearest' })
    }
  }, [error, pending])

  function fieldError(field: Field) {
    return error?.field === field ? { 'aria-invalid': true, 'aria-describedby': errorId } : {}
  }
  function inlineError(field: Field) {
    return error?.field === field && <span id={errorId} role="alert">{error.message}</span>
  }

  const members = projectMembers(project)
  const options = members.filter(person => searchMatches(query, memberLabel(project, person.id)))
  function change(values: Partial<Draft>) {
    setError(undefined)
    store({ ...datePlan, ...draft, ...values })
  }

  function toggle(id: string) {
    change({ ids: plan.ids.includes(id) ? plan.ids.filter(value => value !== id) : [...plan.ids, id] })
  }
  async function mutate(request: () => Promise<unknown>, complete: () => Promise<void>) {
    if (lock.current) return
    lock.current = true
    setPending(true)
    setError(undefined)
    let saved = false
    try {
      await request()
      saved = true
      store(null)
      await complete()
    } catch (cause) {
      setError({ message: saved ? '저장했지만 화면을 새로 불러오지 못했어요.' : cause instanceof Error ? cause.message : '저장하지 못했어요.' })
    } finally {
      lock.current = false
      setPending(false)
    }
  }
  async function save(title: string, detail: string) {
    if (!task || !end) return savePlan(project.id, { ...plan, title, detail }, task, initial?.source_message_id)
    let rawStart = startAt
    if (!rawStart && plan.start !== task.start_date) {
      const work = await apiRequest<{ start_date: string }>(`/project/${project.id}/work/${task.id}`)
      if (!work.start_date.includes('T') || !Number.isFinite(Date.parse(work.start_date))) {
        throw new Error('기존 시작 시간을 불러오지 못했어요.')
      }
      rawStart = work.start_date
    }
    const patch = {
      ...timedDateChanges({ ...task, start_at: rawStart }, plan),
      ...(title !== task.title && { title }),
      ...(detail !== (task.detail ?? '') && { detail }),
      ...(plan.ids.join() !== (task.assignee_ids ?? []).join() && { assignee_ids: plan.ids }),
    }
    if (Object.keys(patch).length) await updateWork(project.id, task.id, patch)
  }
  return <form ref={form} className="st-editor" noValidate data-keyboard={keyboard} onKeyDown={event => {
    if (event.key === 'Escape' && !event.nativeEvent.isComposing) {
      event.preventDefault()
      event.stopPropagation()
      if (!pending) onClose()
    }
  }} onSubmit={event => {
    event.preventDefault()
    const title = plan.title.trim(), detail = plan.detail.trim()
    if (!title || title.length > 300) return setError({ field: 'title', message: '제목을 1~300자로 입력하세요.' })
    if (detail.length > 20000) return setError({ field: 'detail', message: '내용을 20,000자 이내로 입력하세요.' })
    if (!plan.start) return setError({ field: 'start', message: '시작일을 선택하세요.' })
    if (!plan.due) return setError({ field: 'due', message: '마감일을 선택하세요.' })
    if (startAt && plan.startTime === '') return setError({ field: 'startTime', message: '시작 시간을 입력하세요.' })
    if (end && !plan.dueTime) return setError({ field: 'dueTime', message: '마감 시간을 입력하세요.' })
    if (reversed) return setError({ field: end && plan.start === plan.due ? 'dueTime' : 'due', message: '마감을 시작 이후로 선택하세요.' })
    void mutate(() => save(title, detail), onSaved)
  }}>
    <header><h2>{task ? '할 일 수정' : '새 할 일'}</h2><button type="button" disabled={pending} onClick={onClose}>닫기</button></header>
    <p><strong>{project.name}</strong> · 팀원 전체에게 공유{initial && ' · 대화에서 만들기'}</p>
    <fieldset disabled={pending}>
      <label>제목<input ref={titleInput} name="title" maxLength={300} required {...fieldError('title')} value={plan.title} onChange={e => change({ title: e.target.value })} />{inlineError('title')}</label>
      <div className="st-people">
        <strong>담당자</strong>
        {members.some(person => person.id === memberId) && !plan.ids.includes(memberId) &&
          <button type="button" onClick={() => toggle(memberId)}>나에게 배정</button>}
        {plan.ids.map(id => <button key={id} type="button" aria-label={memberLabel(project, id) + ' 선택 해제'} onClick={() => toggle(id)}>{memberLabel(project, id)} ×</button>)}
      </div>
      <details><summary>담당자 선택</summary>
        <SearchField label="담당자 검색" placeholder="팀원 이름으로 찾기" value={query} onChange={setQuery} />
        <div className="st-options">{options.length ? options.map(({ id }) => <label key={id}>
          <input type="checkbox" checked={plan.ids.includes(id)} onChange={() => toggle(id)} />{memberLabel(project, id)}
        </label>) : '선택할 팀원이 없어요.'}</div>
      </details>
      <div className="st-dates">
        <label>시작일<input type="date" name="start" required value={plan.start} {...fieldError('start')} onChange={e => change({ start: e.target.value })} />{inlineError('start')}</label>
        <label>마감일<input type="date" name="due" required value={plan.due} min={plan.start} {...fieldError('due')} onChange={e => change({ due: e.target.value })} />{inlineError('due')}</label>
        {startAt && <label>시작 시간<input type="time" name="startTime" required value={plan.startTime ?? ''} {...fieldError('startTime')} onChange={e => change({ startTime: e.target.value })} />{inlineError('startTime')}</label>}
        {end && <label>마감 시간<input type="time" name="dueTime" required value={plan.dueTime ?? ''} {...fieldError('dueTime')} onChange={e => change({ dueTime: e.target.value })} />{inlineError('dueTime')}</label>}
      </div>
      <div className="st-quick">{['오늘', '내일'].map((text, index) => <button key={text} type="button" onClick={() => change({ due: shiftDay(today, index) })}>{text}</button>)}
        <small>서울 기준 · {end ? '시간 지정' : '종일 마감'}</small>
      </div>
      <label>내용 (선택)<textarea name="detail" maxLength={20000} {...fieldError('detail')} value={plan.detail} onChange={e => change({ detail: e.target.value })} />{inlineError('detail')}</label>
      {task && onDeleted && <button className="st-danger" type="button" onClick={() => {
        if (window.confirm(`‘${task.title}’ 할 일을 팀에서 삭제할까요?`)) void mutate(() => deleteWork(project.id, task.id), onDeleted)
      }}>할 일 삭제</button>}
    </fieldset>
    <footer>
      {error && !error.field && <p ref={errorText} role="alert" tabIndex={-1}>{error.message}</p>}
      <div><small role="status">{draft ? '이 탭에 초안 저장됨' : '초안은 나만 볼 수 있어요.'}</small>
        {draft && <button type="button" disabled={pending} onClick={() => {
          store(null); setError(undefined); setQuery(''); titleInput.current?.focus()
        }}>초안 버리기</button>}
        <button className="st-primary" type="submit" disabled={pending}>{pending ? '저장 중…' : '저장'}</button>
      </div>
    </footer>
  </form>
}