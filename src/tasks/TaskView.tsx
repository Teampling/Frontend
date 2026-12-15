import { useLayoutEffect, useRef, useState } from 'react'
import { changeWorkStatus } from '../api/work'
import { useAuth } from '../app/AuthProvider'
import { statuses, type Project, type Status } from '../data'
import { projectUrl, type RouteLinkClick } from '../shared/navigation'
import { useListState } from '../shared/storage'
import { Icon } from '../shared/ui/Icon'
import { More, SearchField, searchMatches } from '../shared/ui/ListControls'
import { assigneeNames, canMove, laneOf, lanes, memberLabel, statusLabel, taskKey, taskLinkId, type Lane, type TaskEntry } from './model'
import { TaskCalendar } from './TaskCalendar'
import { TaskCard } from './TaskCard'
import { taskLabel } from './taskReview'
import { TaskEditor } from './TaskEditor'
import { taskCollectionCss } from './taskMobileStyles'
import { matchesTaskRelation, orderMyTasks, type TaskRelation } from './taskList'

type Props = {
  entries: TaskEntry[]; project?: Project; reload: () => Promise<void>; onTaskLink: RouteLinkClick; memberFilter?: string
}
const listColumns = ['할 일', '마감', '담당자', '상태']
const views = { board: '보드', list: '목록', cal: '달력' } as const
type View = keyof typeof views
const relations = { all: '전체', assigned: '내가 맡은 일', delegated: '부탁한 일', unassigned: '담당 지정 필요', review: '내가 검토할 일' } as const
type Filters = { query: string; status: string; relation: Exclude<TaskRelation, 'authored'>; member: string }
const clear: Filters = { query: '', status: '', relation: 'all', member: '' }

export function TaskView(props: Props) {
  const memberId = useAuth().member?.id
  const scope = `studio-${memberId}/${props.project?.id ?? 'mine'}/${props.memberFilter ?? ''}`
  return <TaskCollection key={scope} {...props} scope={scope} memberId={memberId} />
}

function TaskCollection({ entries, project, reload, onTaskLink, memberFilter, scope, memberId }: Props & { scope: string; memberId?: string }) {
  const [view, setView] = useListState<View>(scope + '-view', project ? 'board' : 'list')
  const [filters, setFilters] = useListState<Filters>(scope + '-filters', project ? clear : { ...clear, relation: 'assigned' })
  const [limits, setLimits] = useListState<Record<string, number>>(scope + '-limits', {})
  const [lane, setLane] = useListState<Lane | null>(scope + '-lane', null)
  const [panel, setPanel] = useState<'search' | 'filter' | ''>('')
  const [creating, setCreating] = useState(false)
  const [feedback, setFeedback] = useState('')
  const [moving, setMoving] = useState('')
  const [drag, setDrag] = useState<TaskEntry>()
  const [target, setTarget] = useState<Lane>()
  const addButton = useRef<HTMLButtonElement>(null)
  const search = useRef<HTMLInputElement>(null)
  const lock = useRef(false)
  const allRoute = !project && globalThis.location?.hash === '#tasks/all'
  const { query, relation } = filters
  const searching = Boolean(query.trim())
  const displayedView = searching ? 'list' : view
  const status = searching ? '' : filters.status
  const member = memberFilter || filters.member
  const defaultInbox = !project && relation === 'assigned' && !query && !status && !member
  const filtered = Boolean(searching || relation !== 'all' || status || member)
  const visible = orderMyTasks(entries.filter(({ task, project: owner }) =>
    (project || matchesTaskRelation(task, relation, memberId)) && (!member || task.assignee_ids?.includes(member)) &&
    (!status || status === laneOf(task)) && (!searching || query.trim().split(/\s+/).every(term =>
      /^#\d+$/.test(term) ? taskLabel(task, '') === term : searchMatches(term, task.title, owner.name, assigneeNames(owner, task))))))
  const groups = lanes.map(name => ({ name, items: visible.filter(({ task }) => laneOf(task) === name) }))
  const active = status || lane || lanes[0]
  function apply(change: Partial<Filters>) {
    setFilters({ ...filters, ...change })
    setLimits({})
    setLane(null)
    setFeedback('')
  }
  // A search is a temporary list, not a change to the saved board or calendar.
  function changeQuery(value: string) {
    setFilters({ ...filters, query: value })
    setLimits(prev => ({ ...prev, 검색: 15 }))
    setFeedback('')
  }
  function reset() {
    apply(clear)
    setPanel('')
    if (project && memberFilter) location.hash = projectUrl(project, 'work')
  }
  // Each explicit “all” entry starts clean; the same history entry on Back keeps its context.
  useLayoutEffect(() => {
    if (!allRoute || history.state?.taskListMember === memberId) return
    history.replaceState({ ...history.state, taskListMember: memberId }, '')
    reset()
    setView('list')
  }, [allRoute, memberId])
  useLayoutEffect(() => { if (panel === 'search') search.current?.focus() }, [panel])

  async function changeTask({ project: owner, task }: TaskEntry, next: Status) {
    if (lock.current || task.status === next || !canMove(task, memberId, next)) return
    lock.current = true
    setMoving(taskKey(owner, task))
    setFeedback('')
    let saved = false
    try {
      await changeWorkStatus(owner.id, task.id, next)
      saved = true
      await reload()
      const destination = laneOf({ ...task, status: next })
      if (displayedView === 'board' && !status) {
        setLane(destination)
        setLimits(prev => ({ ...prev, [destination]: Math.max(prev[destination] ?? 8, visible.length) }))
      }
      setFeedback(`‘${task.title}’ 상태 → ${statusLabel(next)}`)
      requestAnimationFrame(() => document.getElementById(taskLinkId(owner, task))?.focus({ preventScroll: true }))
    } catch (error) {
      setFeedback(saved ? '저장했지만 화면을 새로 불러오지 못했어요.' : error instanceof Error ? error.message : '상태를 변경하지 못했어요.')
    } finally {
      lock.current = false
      setMoving('')
    }
  }
  function endDrag() { setDrag(undefined); setTarget(undefined) }
  function item(entry: TaskEntry) {
    const key = taskKey(entry.project, entry.task)
    return <TaskCard key={key} entry={entry} view={displayedView} personal={!project}
      memberId={memberId} pending={moving === key} onTaskLink={onTaskLink}
      onMove={next => void changeTask(entry, next)} onDrag={e => {
        e.dataTransfer.setData('text/plain', key)
        e.dataTransfer.effectAllowed = 'move'
        setDrag(entry)
      }} endDrag={endDrag} />
  }
  function page(rows: TaskEntry[], name: string, size: number) {
    const shown = limits[name] ?? size
    const next = rows[shown]
    const cards = rows.slice(0, shown).map(item)
    return <>
      {displayedView === 'list' ? <div className="st-list" role="table" aria-label="할 일 목록">
        <div className="st-list-head" role="row">
          {listColumns.map(label => <span role="columnheader" key={label}>{label}</span>)}
        </div>
        {cards}
      </div> : cards}
      {rows.length > size && <More label={name} shown={shown} total={rows.length} nextId={next && taskLinkId(next.project, next.task)}
        onMore={() => setLimits(prev => ({ ...prev, [name]: shown + size }))} />}
    </>
  }
  function close() {
    setCreating(false)
    requestAnimationFrame(() => addButton.current?.focus())
  }
  if (creating && project) return <TaskEditor project={project} onClose={close} onSaved={async () => {
    close()
    try { await reload() } catch { setFeedback('할 일을 저장했지만 화면을 새로 불러오지 못했어요.') }
  }} />
  return <section className="st-tasks" aria-label="할 일">
    <style>{taskCollectionCss}</style>
    <div className="st-tools">
      <div className="st-views" role="group" aria-label="할 일 보기">
        {(Object.keys(views) as View[]).map(key => <button key={key} aria-pressed={displayedView === key} onClick={() => {
          if (searching) changeQuery('')
          setView(key)
        }}>
          <Icon name={key} size={16} />{views[key]}</button>)}
      </div>
      <button aria-label="할 일 검색" aria-expanded={panel === 'search'} onClick={() => setPanel(panel === 'search' ? '' : 'search')}><Icon name="search" size={17} /></button>
      <button aria-label={defaultInbox ? '필터: 내가 맡은 일' : '필터'} className={defaultInbox ? 'st-inbox-filter' : undefined}
        aria-expanded={panel === 'filter'} onClick={() => setPanel(panel === 'filter' ? '' : 'filter')}>
        <Icon name="filter" size={17} /><span>{defaultInbox ? '내가 맡은 일' : '필터'}</span>
      </button>
      {project && <button className="st-primary" ref={addButton} aria-label="할 일 추가" onClick={() => setCreating(true)}><Icon name="plus" size={18} /><span>할 일 추가</span></button>}
    </div>
    {panel === 'search' && <SearchField label="할 일 검색" placeholder="제목·#번호·프로젝트·담당자" inputRef={search} value={query} onChange={changeQuery} />}
    {panel === 'filter' && <div className="st-line st-filters">
      {project ? <select aria-label="담당자 필터" value={member} onChange={e => {
        const id = e.target.value
        if (memberFilter) location.hash = projectUrl(project, id ? 'work/member-' + id : 'work')
        else apply({ member: id })
      }}><option value="">모든 담당자</option>{project.member_records?.map(({ id }) => <option key={id} value={id}>{memberLabel(project, id)}</option>)}</select> :
        <select aria-label="관계 필터" value={relation} onChange={e => apply({ relation: e.target.value as Filters['relation'] })}>
          {Object.entries(relations).map(([key, text]) => <option key={key} value={key}>{text}</option>)}
        </select>}
      {!searching && <select aria-label="상태 필터" value={status} onChange={e => apply({ status: e.target.value })}>
        <option value="">모든 상태</option>{lanes.map(name => <option key={name}>{name}</option>)}
      </select>}
      {!searching && visible.length > 0 && <button onClick={reset}>필터 해제</button>}
    </div>}
    {filtered && !defaultInbox && <div className="st-chips">
      {searching && panel !== 'search' && <button onClick={() => changeQuery('')}>검색: {query} ×</button>}
      {relation !== 'all' && <button onClick={() => apply({ relation: 'all' })}>{relations[relation]} ×</button>}
      {project && member && <button onClick={() => memberFilter ? location.hash = projectUrl(project, 'work') : apply({ member: '' })}>담당: {memberLabel(project, member)} ×</button>}
      {status && <button onClick={() => apply({ status: '' })}>{status} ×</button>}
      <small aria-live="polite">{searching ? '모든 상태 검색 결과' : '필터 결과'} {visible.length}건 · 전체 {entries.length}건</small>
    </div>}
    {feedback && <p role="status">{feedback}</p>}
    {!visible.length && (filtered || view === 'list') && <p className="st-empty">{filtered ? '조건에 맞는 할 일이 없어요.' : '등록된 할 일이 없어요.'}
      {filtered && !searching && <button onClick={reset}>필터 해제</button>}</p>}
    {!visible.length && filtered ? null : displayedView === 'list' ? page(visible, searching ? '검색' : '할 일', 15) : view === 'cal' ? <TaskCalendar scope={scope} entries={visible} renderTask={item} /> : <>
      <div className="st-tabs" role="group" aria-label="상태별 할 일">{groups.map(({ name, items }) =>
        <button key={name} aria-pressed={active === name} onClick={() => { if (status) apply({ status: '' }); setLane(name) }}>{name}<span>{items.length}</span></button>)}</div>
      <div className="st-board" aria-label="칸반 보드">
        {groups.map(({ name, items }) => {
          const next = statuses.find(value => statusLabel(value) === name)
          const accepts = drag && next && drag.task.status !== next && canMove(drag.task, memberId, next)
          return <section key={name} data-board-status={name} data-active={active === name} data-target={target === name}
            onDragOver={e => { if (accepts) e.preventDefault(); setTarget(accepts ? name : undefined) }}
            onDrop={e => { e.preventDefault(); if (drag && next && accepts) void changeTask(drag, next); endDrag() }}>
            <h2><i aria-hidden="true">{name === '완료' && <Icon name="check" size={12} />}</i>{name} <small>{items.length}</small></h2>
            {name === '검토 요청' && !items.length && <p className="st-lane-hint">할 일 상세에서 검토 요청을 보내면 여기에 표시돼요.</p>}
            {items.length ? page(items, name, 8) : name !== '검토 요청' && <p className="st-empty">할 일이 없어요.</p>}
          </section>
        })}
      </div>
    </>}
  </section>
}