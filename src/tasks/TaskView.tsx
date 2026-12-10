import { useEffect, useRef, useState } from 'react'
import type { PointerEvent } from 'react'
import { changeWorkStatus } from '../api/work'
import { useAuth } from '../app/AuthProvider'
import { statuses } from '../data'
import type { Project, Status } from '../data'
import { deadlineInfo } from '../shared/deadlines'
import type { RouteLinkClick } from '../shared/navigation'
import { useListState, useStored } from '../shared/storage'
import { Empty, Heading } from '../shared/ui/Content'
import { More, SearchField, searchMatches } from '../shared/ui/ListControls'
import { assigneeNames, taskKey, taskLinkId, taskUrl } from './model'
import type { TaskEntry } from './model'
import { TaskCalendar } from './TaskCalendar'
import { TaskEditor } from './TaskEditor'
import { matchesTaskRelation, orderMyTasks } from './taskList'
import type { TaskRelation } from './taskList'

export function TaskView({ entries, project, reload, onTaskLink }: {
  entries: TaskEntry[]; project?: Project; reload: () => Promise<void>; onTaskLink: RouteLinkClick
}) {
  const memberId = useAuth().member?.id
  const movementLock = useRef(new Set<string>())
  const [moving, setMoving] = useState(new Set<string>())
  const [view, setView] = useStored<'list' | 'board' | 'schedule'>('task-view', 'list')
  const scope = 'tasks-' + memberId + '/' + (project?.id ?? 'mine')
  const [relation, setRelation] = useListState<TaskRelation>(scope + '-relation', 'all')
  const [statusFilter, setStatusFilter] = useListState(scope + '-status', '전체')
  const [taskQuery, setTaskQuery] = useListState(scope + '-query', '')
  const [taskLimit, setTaskLimit] = useListState(scope + '-limit', 15)
  const [columnLimits, setColumnLimits] = useListState<Partial<Record<Status, number>>>(scope + '-columns', {})
  const [creating, setCreating] = useListState(scope + '-creating', false)
  const [dragging, setDragging] = useState<{ entry: TaskEntry; x: number; y: number } | null>(null)
  const pointerDrag = useRef<{ id: number; entry: TaskEntry; x: number; y: number; moved: boolean; pointerType: string } | null>(null)
  const boardElement = useRef<HTMLDivElement>(null)
  const [dropTarget, setDropTarget] = useState<Status | null>(null)
  const [feedback, setFeedback] = useState('')
  const [movedLink, setMovedLink] = useState('')
  const addButton = useRef<HTMLButtonElement>(null)
  const searchInput = useRef<HTMLInputElement>(null)
  const filterControl = useRef<HTMLSelectElement>(null)
  const matchingTasks = entries.filter(({ task, project: owner }) =>
    (project || matchesTaskRelation(task, relation, memberId)) &&
    searchMatches(taskQuery, task.title, project ? '' : owner.name, assigneeNames(owner, task)))
  const visible = matchingTasks.filter(({ task }) => view === 'board' || statusFilter === '전체' || task.status === statusFilter)
  const listTasks = view === 'list' && !project ? orderMyTasks(visible) : visible
  const shownTasks = listTasks.slice(0, taskLimit)
  const nextTask = listTasks[taskLimit]
  const hasActiveFilters = Boolean(taskQuery.trim() || (!project && relation !== 'all') || (view !== 'board' && statusFilter !== '전체'))
  const summaryTasks = project ? entries : visible

  useEffect(() => {
    if (!movedLink) return
    if (view === 'board' || (view === 'list' && document.activeElement === document.body)) {
      const link = document.getElementById(movedLink)
      if (link) link.focus()
      else if (view === 'list') filterControl.current?.focus()
    }
    setMovedLink('')
  }, [movedLink, view])

  function resetLimits() {
    setTaskLimit(15)
    setColumnLimits({})
  }

  function resetFilters() {
    setTaskQuery('')
    setRelation('all')
    setStatusFilter('전체')
    resetLimits()
    searchInput.current?.focus()
  }

  const noResults = <div className="task-no-results">
    <Empty>{hasActiveFilters ? '검색·필터 조건에 맞는 할 일이 없어요.' : '등록된 할 일이 없어요.'}</Empty>
    {hasActiveFilters && <button type="button" onClick={resetFilters}>검색·필터 초기화</button>}
  </div>

  async function changeTask({ project: owner, task }: TaskEntry, status: Status, source?: HTMLSelectElement) {
    const key = taskKey(owner, task)
    if (!memberId || task.author_id !== memberId || task.status === status || movementLock.current.has(key)) return
    const startedWithFocus = source != null && source === document.activeElement
    movementLock.current.add(key)
    setMoving(new Set(movementLock.current))
    setFeedback('')
    let saved = false
    try {
      await changeWorkStatus(owner.id, task.id, status)
      saved = true
      await reload()
    } catch (error) {
      setFeedback(saved ? '상태를 저장했지만 화면을 새로 불러오지 못했습니다.' :
        error instanceof Error ? error.message : '업무 상태를 변경하지 못했습니다.')
      return
    } finally {
      movementLock.current.delete(key)
      setMoving(new Set(movementLock.current))
    }
    setFeedback(`‘${task.title}’ 이동 완료: ${status}`)
    if (view === 'board') {
      const position = matchingTasks.filter(entry => entry.task.status === status || entry.task === task).findIndex(entry => entry.task === task)
      if (position >= (columnLimits[status] ?? 8)) setColumnLimits(limits => ({ ...limits, [status]: position + 1 }))
      setMovedLink(taskLinkId(owner, task))
    }
    else if (startedWithFocus && (document.activeElement === document.body || document.activeElement === source)) {
      setMovedLink(taskLinkId(owner, task))
    }
  }

  function dropStatus(x: number, y: number) {
    const column = document.elementFromPoint(x, y)?.closest<HTMLElement>('[data-board-status]')
    return statuses.find(status => status === column?.dataset.boardStatus) ?? null
  }

  const touchDragging = Boolean(dragging && pointerDrag.current?.pointerType !== 'mouse')
  useEffect(() => {
    if (!touchDragging) return
    let frame = 0
    function scrollAtEdge() {
      const drag = pointerDrag.current
      const board = boardElement.current
      if (!drag || !board) return
      const bounds = board.getBoundingClientRect()
      const horizontal = drag.x < bounds.left + 35 ? -7 : drag.x > bounds.right - 35 ? 7 : 0
      const vertical = drag.y < 75 ? -9 : drag.y > window.innerHeight - 115 ? 9 : 0
      if (horizontal && board.scrollWidth > board.clientWidth) board.scrollLeft += horizontal
      if (vertical) window.scrollBy({ top: vertical, behavior: 'instant' })
      const status = dropStatus(drag.x, drag.y)
      setDropTarget(status === drag.entry.task.status ? null : status)
      frame = requestAnimationFrame(scrollAtEdge)
    }
    frame = requestAnimationFrame(scrollAtEdge)
    return () => cancelAnimationFrame(frame)
  }, [touchDragging])

  function startDrag(event: PointerEvent<HTMLElement>, entry: TaskEntry) {
    if (!memberId || entry.task.author_id !== memberId || movementLock.current.has(taskKey(entry.project, entry.task))) return
    if (!event.isPrimary || event.button !== 0 || !(event.target instanceof Element) || event.target.closest('a, button')) return
    if (event.pointerType !== 'mouse' && !event.target.closest('.task-grip')) return
    event.preventDefault()
    pointerDrag.current = { id: event.pointerId, entry, x: event.clientX, y: event.clientY, moved: false, pointerType: event.pointerType }
    event.currentTarget.setPointerCapture(event.pointerId)
  }

  function moveDrag(event: PointerEvent<HTMLElement>) {
    const drag = pointerDrag.current
    if (!drag || drag.id !== event.pointerId) return
    if (!drag.moved && Math.hypot(event.clientX - drag.x, event.clientY - drag.y) < 5) return
    drag.moved = true
    drag.x = event.clientX
    drag.y = event.clientY
    const status = dropStatus(drag.x, drag.y)
    setDropTarget(status === drag.entry.task.status ? null : status)
    setDragging({ entry: drag.entry, x: event.clientX, y: event.clientY })
  }

  function clearDrag() {
    pointerDrag.current = null
    setDragging(null)
    setDropTarget(null)
  }

  function finishDrag(event: PointerEvent<HTMLElement>) {
    const drag = pointerDrag.current
    if (!drag || drag.id !== event.pointerId) return
    const status = drag.moved ? dropStatus(event.clientX, event.clientY) : null
    if (status) changeTask(drag.entry, status)
    clearDrag()
  }

  function item(entry: TaskEntry) {
    const { task, project: owner } = entry
    const board = view === 'board'
    const deadline = !board && task.status !== '완료' ? deadlineInfo(task.due) : null
    const canEdit = Boolean(memberId && task.author_id === memberId)
    const pendingMove = moving.has(taskKey(owner, task))
    const canDrag = board && canEdit && !pendingMove
    const index = statuses.indexOf(task.status)
    const previous = statuses[index - 1]
    const next = statuses[index + 1]
    return <article key={taskKey(owner, task)} className="task" data-task-card={canDrag || undefined}
      data-dragging={dragging && taskKey(owner, task) === taskKey(dragging.entry.project, dragging.entry.task) ? true : undefined}
      onPointerDown={canDrag ? event => startDrag(event, entry) : undefined}
      onPointerMove={canDrag ? moveDrag : undefined}
      onPointerUp={canDrag ? finishDrag : undefined}
      onPointerCancel={canDrag ? clearDrag : undefined}
      onLostPointerCapture={canDrag ? clearDrag : undefined}>
      {canDrag && <span className="task-grip" aria-hidden="true">⠿</span>}
      <div className="task-title">
        <a draggable={false} className="task-link text-preview" id={taskLinkId(owner, task)} href={taskUrl(owner, task)} onClick={onTaskLink}>{task.title}</a>
        {!project && <small className="text-preview">{owner.name}</small>}
      </div>
      <span className="task-person text-preview">{assigneeNames(owner, task)}</span>
      <span className="task-date" data-deadline={deadline?.kind}>{task.due ? <time dateTime={task.due} title={task.due}>
        {deadline?.label ?? task.due.slice(5).replace('-', '.')}
      </time> : '기한 없음'}</span>
      {!canEdit ? !board && <span className="task-status">{task.status}</span> : board ? <div className="board-move" role="group" aria-label={task.title + ' 상태 이동'}>
        {previous && <button type="button" className="move-button" disabled={pendingMove} aria-label={`${task.title}: 이전 상태(${previous})로 이동`} onClick={() => changeTask(entry, previous)}><span className="move-arrow previous" aria-hidden="true" />{previous}</button>}
        {next && <button type="button" className="move-button" disabled={pendingMove} aria-label={`${task.title}: 다음 상태(${next})로 이동`} onClick={() => changeTask(entry, next)}>{next}<span className="move-arrow next" aria-hidden="true" /></button>}
      </div> : <select className="status task-status" disabled={pendingMove} data-status={task.status} aria-label={task.title + ' 상태'} value={task.status} onChange={event => changeTask(entry, event.currentTarget.value as Status, event.currentTarget)}>
        {statuses.map(status => <option key={status}>{status}</option>)}
      </select>}
    </article>
  }

  return <>
    {project && <Heading title="할 일"><button ref={addButton} className="primary" aria-expanded={creating} onClick={() => setCreating(true)}>할 일 추가</button></Heading>}
    <div className={`toolbar task-toolbar${project ? '' : ' my-task-toolbar'}`}>
      <SearchField className="task-search" label="업무 검색" placeholder={project ? '업무명 또는 담당자로 찾기' : '업무명·프로젝트·담당자 검색'} inputRef={searchInput} value={taskQuery} onChange={next => {
        setTaskQuery(next)
        resetLimits()
      }} />
      <div className="task-controls">
        {!project && <select aria-label="담당·작성 필터" value={relation} onChange={event => {
          setRelation(event.target.value as TaskRelation)
          resetLimits()
        }}>
          <option value="all">담당·작성 전체</option>
          <option value="assigned">내가 담당</option>
          <option value="authored">내가 작성</option>
        </select>}
        {view !== 'board' && <select ref={filterControl} aria-label="상태 필터" value={statusFilter} onChange={event => { setStatusFilter(event.target.value); setTaskLimit(15) }}>
          <option value="전체">{project ? '전체' : '상태 전체'}</option>
          {statuses.map(status => <option key={status}>{status}</option>)}
        </select>}
        <div className="segmented" role="group" aria-label="할 일 보기">
          <button aria-pressed={view === 'list'} onClick={() => setView('list')}>목록</button>
          <button aria-pressed={view === 'board'} onClick={() => setView('board')}>칸반</button>
          <button aria-pressed={view === 'schedule'} onClick={() => setView('schedule')}>달력</button>
        </div>

        <small className="muted task-summary" aria-live="polite">{summaryTasks.filter(({ task }) => task.status === '완료').length} / {summaryTasks.length} 완료</small>
      </div>
    </div>
    {view === "board" && <p className="board-hint">손잡이를 끌거나 카드의 이동 버튼을 누르세요.</p>}
    <p className="status-feedback" role="status">{feedback}</p>
    {creating && project && <TaskEditor project={project} onSaved={async () => {
      setCreating(false)
      try { await reload() } catch { setFeedback('업무를 저장했지만 화면을 새로 불러오지 못했습니다.') }
      addButton.current?.focus()
    }} onClose={() => {
      setCreating(false)
      addButton.current?.focus()
    }} />}
    {!visible.length && (view === 'list' || hasActiveFilters) && noResults}
    {view === 'list' ? shownTasks.length > 0 && <div className={`task-list${project ? '' : ' my-task-list'}`}>
      <div className="table-head"><span>업무</span><span>담당자</span><span>마감일</span><span>상태</span></div>
      {shownTasks.map(item)}
    </div> : view === 'schedule' ? <TaskCalendar scope={scope} entries={visible} renderTask={item} /> : <div ref={boardElement} className="board" aria-label="칸반 보드">
      {statuses.map(status => {
        const group = visible.filter(({ task }) => task.status === status)
        const nextCard = group[columnLimits[status] ?? 8]
        return <section key={status} className="column" aria-label={status} data-board-status={status} data-drop-active={dropTarget === status || undefined}>
          <h3 className="column-header">{status} <span>{group.length}</span></h3>
          {group.length ? group.slice(0, columnLimits[status] ?? 8).map(item) : <Empty>할 일이 없어요.</Empty>}
          {group.length > 8 && <More shown={columnLimits[status] ?? 8} total={group.length} label={status} nextId={nextCard && taskLinkId(nextCard.project, nextCard.task)} onMore={() => setColumnLimits(limits => ({ ...limits, [status]: (limits[status] ?? 8) + 8 }))} />}
        </section>
      })}
      {dragging && <div className="drag-preview" aria-hidden="true" style={{ left: dragging.x, top: dragging.y }}>{dragging.entry.task.title}</div>}
    </div>}
    {view === 'list' && listTasks.length > 15 && <More shown={taskLimit} total={listTasks.length} label="업무" nextId={nextTask && taskLinkId(nextTask.project, nextTask.task)} onMore={() => setTaskLimit(limit => limit + 15)} />}
  </>
}
