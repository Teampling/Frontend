import { useEffect, useId, useLayoutEffect, useRef, useState } from 'react'
import { isAccessFailure } from '../api/client'
import { deleteWork, getWork, savePlan, type ProjectTask, type TaskPlan } from '../api/work'
import { useAuth } from '../app/AuthProvider'
import { PrerequisitePicker } from '../coordination/Prerequisites'
import { savePrerequisites, type PrerequisiteChange } from '../coordination/prerequisiteChanges'
import { originalWorkUrl } from '../coordination/routes'
import type { Project, Task } from '../data'
import { dateRangeReversed, shiftDay } from '../shared/dates'
import { projectMembers } from '../shared/project'
import { useListState } from '../shared/storage'
import { SearchField, searchMatches } from '../shared/ui/ListControls'
import { observeVisibleRefresh } from '../submission/freshness'
import { contributor, memberLabel } from './model'
import { applyEdits, changePlan, legacyEdits, planConflicts, resolveEdit, taskPlan, type TaskEdits } from './taskDraft'
import './taskCollection.css'
import { planDates, teamDay, timedDateChanges, timedEnd } from './taskDates'

const groupLabels = { title: '제목', detail: '내용', ids: '담당자', schedule: '일정' }
type Field = 'title' | 'detail' | 'start' | 'due' | 'startTime' | 'dueTime'
type FormError = { message: string; field?: Field }

type Draft = (TaskPlan | { edits: TaskEdits }) & { prerequisites?: PrerequisiteChange[]; savedWork?: { id: string; title: string } }

type Props = {
  project: Project; task?: Task; onSaved: () => Promise<void>; onClose: () => void; onDeleted?: () => Promise<void>
  initial?: { title: string; detail: string; source_message_id?: Task['source_message_id'] }
}

export function TaskEditor(props: Props) {
  const id = useAuth().member?.id ?? ''
  const assignee = props.task && props.task.author_id !== id
  const scope = `plan-${id}/${props.project.id}/${props.task?.id ?? 'new'}/${props.initial?.source_message_id ?? ''}${assignee ? '/assigned' : ''}`
  if (props.task && !contributor(props.task, id)) return <AccessChanged onClose={props.onClose} />
  return <PlanForm key={scope} {...props} scope={scope} memberId={id} />
}

function AccessChanged({ onClose }: Pick<Props, 'onClose'>) {
  return <section><p role="alert">할 일 수정 권한이 바뀌었어요. 최신 상태를 확인하세요.</p>
    <button type="button" onClick={onClose}>닫기</button></section>
}

function PlanForm({ project, task: original, initial, onClose, onSaved, onDeleted, scope, memberId }: Props & { scope: string; memberId: string }) {
  const [fresh, setFresh] = useState<ProjectTask>()
  const task = fresh ?? original
  const [draft, store] = useListState<Draft | null>(scope, null)
  const prerequisites = draft?.prerequisites ?? []
  const savedWork = draft?.savedWork
  const fullDraft = draft && 'title' in draft ? draft : null
  const [query, setQuery] = useState('')
  const [error, setError] = useState<FormError>()
  const [keyboard, setKeyboard] = useState(false)
  const readVersion = useRef(0)
  const form = useRef<HTMLFormElement>(null)
  const conflictText = useRef<HTMLParagraphElement>(null)
  const errorText = useRef<HTMLParagraphElement>(null)
  const errorId = useId()
  const [pending, setPending] = useState(false)
  const lock = useRef(false)
  const titleInput = useRef<HTMLInputElement>(null)
  const today = teamDay()
  const end = task && timedEnd(task)
  const workId = task?.id
  const canAssign = !task || task.author_id === memberId
  const [accessChanged, setAccessChanged] = useState(false)
  const access = useRef<AbortController | null>(null)
  const listed = project.tasks?.find(item => item.id === workId)
  // The editor replaces the live detail. Recheck the role on activity and immediately before a write.
  async function checkAccess() {
    if (!workId) return undefined
    const signal = access.current?.signal
    if (!signal || signal.aborted) return null
    const version = ++readVersion.current
    try {
      const current = await getWork(project.id, workId, signal)
      if (signal.aborted || version !== readVersion.current) return null
      if (contributor(current, memberId) && (current.author_id === memberId) === canAssign) {
        setFresh(current)
        return current
      }
    } catch (cause) {
      if (signal.aborted || version !== readVersion.current) return null
      if (!isAccessFailure(cause)) throw cause
    }
    setAccessChanged(true)
    return null
  }
  useEffect(() => {
    if (!workId) return
    const controller = access.current = new AbortController()
    const refresh = () => { if (!lock.current) void checkAccess().catch(() => { /* Retry on save. */ }) }
    const stop = observeVisibleRefresh(refresh)
    refresh()
    return () => { controller.abort(); stop() }
  }, [project.id, workId, memberId, canAssign, listed?.author_id, listed?.assignee_ids?.join()])
  const startAt = (task as (Task & { start_at?: string }) | undefined)?.start_at
  const snapshot: TaskPlan = task ? taskPlan(task) : {
    title: initial?.title ?? '', detail: initial?.detail ?? '', ids: [], start: today, due: '', allDay: true, startTime: '00:00',
  }
  const edits = draft && 'edits' in draft ? draft.edits : task && fullDraft ? legacyEdits(snapshot, fullDraft, canAssign) : {}
  const plan = task ? applyEdits(snapshot, edits) : { ...snapshot, ...fullDraft }
  const conflicts = planConflicts(snapshot, edits)
  function reversed() {
    if (dateRangeReversed(plan.start, plan.due)) return true
    if (plan.allDay) return false
    const dates = planDates(plan)
    if (!task || !end) return Date.parse(dates.start_date) > Date.parse(dates.end_date)
    if (!startAt) return false
    const changes = timedDateChanges({ ...task, start_at: startAt }, plan)
    return Date.parse(changes.start_date ?? startAt) > Date.parse(changes.end_date ?? end)
  }

  useEffect(() => {
    if (!conflictText.current && window.matchMedia('(pointer: fine)').matches) titleInput.current?.focus()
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
    if (pending) return
    const control = error?.field ? form.current?.elements.namedItem(error.field) : error ? errorText.current : conflictText.current
    if (control instanceof HTMLElement) {
      const disclosure = control.closest('details')
      if (disclosure) disclosure.open = true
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
  function change(values: Partial<TaskPlan>) {
    setError(undefined)
    if (!task) return store({ ...plan, ...values })
    storeEdits(changePlan(snapshot, edits, values))
  }
  function storeEdits(next: TaskEdits, links = prerequisites) {
    store(Object.values(next).some(Boolean) || links.length ? { edits: next, prerequisites: links } : null)
  }
  function latest(group: keyof TaskEdits) {
    if (group === 'ids') return snapshot.ids.map(id => memberLabel(project, id)).join(', ') || '미배정'
    if (group === 'schedule') return snapshot.allDay ? `${snapshot.start} ~ ${snapshot.due} · 종일`
      : `${snapshot.start} ${snapshot.startTime} ~ ${snapshot.due} ${snapshot.dueTime}`
    return snapshot[group] || '없음'
  }

  function toggle(id: string) {
    change({ ids: plan.ids.includes(id) ? plan.ids.filter(value => value !== id) : [...plan.ids, id] })
  }

  async function link(savedWork: { id: string; title: string }) {
    // From this point even a remount must resume the links, never repeat the work POST/PATCH.
    function checkpoint(remaining: PrerequisiteChange[]) {
      store({ edits: {}, savedWork, prerequisites: remaining })
    }
    checkpoint(prerequisites)
    try {
      await savePrerequisites(project.id, savedWork.id, prerequisites, checkpoint)
    } finally {
      window.dispatchEvent(new Event('teampling:activity'))
    }
  }
  async function mutate(action: 'save' | 'delete' | 'finish') {
    if (lock.current || (action === 'finish' && !savedWork)) return
    lock.current = true
    setPending(true)
    setError(undefined)
    let saved = false
    try {
      const current = action === 'finish' ? undefined : await checkAccess()
      if (current === null) return
      if (action === 'delete') {
        if (!current || !canAssign || !onDeleted) return
        await deleteWork(project.id, current.id)
      } else if (savedWork) {
        if (action !== 'finish') await link(savedWork)
      } else {
        const server = current && taskPlan(current)
        if (server && planConflicts(server, edits).length) return
        const next = server ? applyEdits(server, edits) : { ...plan }
        if (!server || edits.title) next.title = next.title.trim()
        if (!server || edits.detail) next.detail = next.detail.trim()
        const result = await savePlan(project.id, next, current, initial?.source_message_id, memberId)
        const id = current?.id ?? result?.id
        if (id && prerequisites.length) await link({ id, title: next.title })
      }
      saved = true
      store(null)
      if (action === 'delete') await onDeleted?.()
      else await onSaved()
    } catch (cause) {
      setError({ message: saved ? '저장했지만 화면을 새로 불러오지 못했어요.' : cause instanceof Error ? cause.message : '저장하지 못했어요.' })
    } finally {
      lock.current = false
      setPending(false)
    }
  }
  if (accessChanged) return <AccessChanged onClose={onClose} />
  if (savedWork && pending) return <section className="st-editor"><p role="status">먼저 끝낼 일을 저장하는 중…</p></section>
  if (savedWork) return <section className="st-editor">
    <h2>할 일을 저장했어요</h2>
    <p><a href={originalWorkUrl(project.id, savedWork.id)}>{savedWork.title}</a>의 먼저 끝낼 일만 저장하면 돼요.</p>
    <fieldset>
      <PrerequisitePicker projectId={project.id} taskId={savedWork.id} changes={prerequisites}
        onChange={next => { setError(undefined); store({ edits: {}, savedWork, prerequisites: next }) }} />
    </fieldset>
    <footer>
      {error && <p ref={errorText} role="alert" tabIndex={-1}>{error.message}</p>}
      <div><button type="button" onClick={() => void mutate('finish')}>남은 변경 버리기</button>
        <button type="button" className="st-primary" onClick={() => void mutate('save')}>연결 다시 저장</button></div>
    </footer>
  </section>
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
    if (!plan.allDay && !plan.startTime && (!end || startAt)) return setError({ field: 'startTime', message: '시작 시간을 입력하세요.' })
    if (!plan.allDay && !plan.dueTime) return setError({ field: 'dueTime', message: '마감 시간을 입력하세요.' })
    if (reversed()) return setError({ field: !plan.allDay && plan.start === plan.due ? 'dueTime' : 'due', message: '마감을 시작 이후로 선택하세요.' })
    if (!conflicts.length) void mutate('save')
  }}>
    <header><h2>{task ? '할 일 수정' : '새 할 일'}</h2><button type="button" disabled={pending} onClick={onClose}>닫기</button></header>
    <p>{initial ? <>대화에서 만든 할 일이 <strong>{project.name}</strong> 팀원 전체에게 보여요.</> : '저장하면 팀원 전체에게 보여요.'}</p>
    <fieldset disabled={pending}>
      {conflicts.map((group, index) => <section key={group}>
        <p ref={index === 0 ? conflictText : undefined} tabIndex={-1} role="alert">{groupLabels[group]} 항목이 최신 버전과 달라요. 저장할 값을 선택하세요.</p>
        <p style={{ overflowWrap: 'anywhere', whiteSpace: 'pre-wrap' }}>최신 {groupLabels[group]}: {latest(group)}</p>
        <button type="button" onClick={() => storeEdits(resolveEdit(snapshot, edits, group, false))}>최신 {groupLabels[group]} 사용</button>
        <button type="button" onClick={() => storeEdits(resolveEdit(snapshot, edits, group, true))}>초안 {groupLabels[group]} 유지</button>
      </section>)}
      <label>제목 (필수)<input ref={titleInput} name="title" maxLength={300} required {...fieldError('title')} value={plan.title} onChange={e => change({ title: e.target.value })} />
        <small className="st-count">{plan.title.length}/300자</small>{inlineError('title')}</label>
      <label>마감일 (필수)<input type="date" name="due" required value={plan.due} min={plan.start} {...fieldError('due')} onChange={e => change({ due: e.target.value })} />{inlineError('due')}</label>
      <div className="st-quick">{['오늘', '내일'].map((text, index) => <button key={text} type="button" onClick={() => {
        const due = shiftDay(today, index)
        // A quick deadline before the start day moves the start day with it.
        change(plan.start > due ? { due, start: due } : { due })
      }}>{text}</button>)}<small>마감일은 꼭 정해야 해요.</small></div>
      {plan.due && reversed() && <p role="alert">마감이 시작보다 빨라요. 마감을 시작 이후로 선택해 주세요.</p>}
      <label>내용 (선택)<textarea name="detail" maxLength={20000} {...fieldError('detail')} value={plan.detail} onChange={e => change({ detail: e.target.value })} />
        <small className="st-count">{plan.detail.length}/20000자</small>{inlineError('detail')}</label>
      {canAssign ? <>
        <div className="st-people">
          <strong>담당자</strong>
          {members.some(person => person.id === memberId) && !plan.ids.includes(memberId) &&
            <button type="button" onClick={() => toggle(memberId)}>나에게 배정</button>}
          {plan.ids.map(id => <button key={id} type="button" aria-label={memberLabel(project, id) + ' 선택 해제'} onClick={() => toggle(id)}>{memberLabel(project, id)} ×</button>)}
        </div>
        {!plan.ids.length && <p className="st-warn">담당자를 지정하지 않았어요. 저장하면 ‘담당 지정 필요’로 보여요.</p>}
        <details><summary>담당자 선택</summary>
          <SearchField label="담당자 검색" placeholder="팀원 이름으로 찾기" value={query} onChange={setQuery} />
          <div className="st-options">{options.length ? options.map(({ id }) => <label key={id}>
            <input type="checkbox" checked={plan.ids.includes(id)} onChange={() => toggle(id)} />{memberLabel(project, id)}
          </label>) : '선택할 팀원이 없어요.'}</div>
        </details>
      </> : <p className="st-people"><strong>담당자</strong> {task.assignee_ids?.map(id => memberLabel(project, id)).join(', ')}
        <small>담당자 배정은 작성자만 할 수 있어요.</small></p>}
      <details><summary>시작일과 시간 · {plan.allDay ? '종일' : '시간 지정'}</summary>
        <label className="tp-all-day"><input type="checkbox" checked={plan.allDay}
          onChange={e => {
            const allDay = e.target.checked
            change(allDay ? { allDay } : { allDay, startTime: plan.startTime, dueTime: plan.dueTime ?? '23:59' })
          }} />종일 <small>한국 시간 기준</small></label>
        <div className="st-dates">
          <label>시작일<input type="date" name="start" required value={plan.start} {...fieldError('start')} onChange={e => change({ start: e.target.value })} />{inlineError('start')}</label>
          {!plan.allDay && <label>시작 시간<input type="time" name="startTime" required value={plan.startTime ?? (end ? '' : '00:00')} {...fieldError('startTime')} onChange={e => change({ startTime: e.target.value })} />{inlineError('startTime')}</label>}
          {!plan.allDay && <label>마감 시간<input type="time" name="dueTime" required value={plan.dueTime ?? ''} {...fieldError('dueTime')} onChange={e => change({ dueTime: e.target.value })} />{inlineError('dueTime')}</label>}
        </div>
      </details>
      <PrerequisitePicker projectId={project.id} taskId={workId} changes={prerequisites} onChange={next => {
        setError(undefined)
        if (task) storeEdits(edits, next)
        else store({ ...plan, prerequisites: next })
      }} />
      {task && canAssign && onDeleted && <button className="st-danger" type="button" onClick={() => {
        if (window.confirm(`‘${task.title}’ 할 일을 팀에서 삭제할까요?`)) void mutate('delete')
      }}>할 일 삭제</button>}
    </fieldset>
    <footer>
      {error && !error.field && <p ref={errorText} role="alert" tabIndex={-1}>{error.message}</p>}
      <div><small role="status">{draft ? '이 탭에 초안 저장됨' : '초안은 나만 볼 수 있어요.'}</small>
        {draft && <button type="button" disabled={pending} onClick={() => {
          store(null); setError(undefined); setQuery(''); titleInput.current?.focus()
        }}>초안 버리기</button>}
        <button className="st-primary" type="submit" disabled={pending || conflicts.length > 0}>{pending ? '저장 중…' : '저장'}</button>
      </div>
    </footer>
  </form>
}
