import { useId, useRef, useState } from 'react'
import { RequestComposer } from '../coordination/WorkCoordination'
import type { Task } from '../data'
import { Avatar } from '../shared/ui/Avatar'
import { searchMatches } from '../shared/ui/ListControls'
import { TaskCalendar } from '../tasks/TaskCalendar'
import { TaskCard, TaskDue } from '../tasks/TaskCard'
import { assigneeNames, laneLabel, laneOf, lanes, type TaskEntry } from '../tasks/model'
import { members } from './landingExample'

function RequestPreview({ task }: { task: Task }) {
  const formId = useId()
  const [tried, setTried] = useState(false)
  const owners = task.assignee_ids ?? []
  return <div className="tp-coord preview-requests">
    <p>미리보기에서는 팀원에게 알림이 가지 않아요.</p>
    <RequestComposer formId={formId} memberId={owners[0]} workId={task.id} saving={false}
      data={{ people: members.map(m => ({ id: m.id, name: m.username })), works: [{
        id: task.id, assignee_ids: owners, state: task.status === '완료' ? 'done' : task.status === '진행 중' ? 'doing' : 'planned',
      }] }} save={async () => { setTried(true); return true }} />
    {tried && <p role="status">미리보기 요청을 마쳤어요. 실제로 전송되지 않았어요.</p>}
  </div>
}

function Detail({ entry: { task, project } }: { entry: TaskEntry }) {
  const [requests, setRequests] = useState(false)
  return <section className="st-detail preview-detail" aria-label="할 일 상세">
    <header className="tp-task-heading">
      <div className="tp-task-eyebrow"><small>#{task.work_number}</small>
        <span className="preview-state" data-status={task.status}>{task.status}</span>
      </div>
      <h3>{task.title}</h3>
    </header>
    <div className="preview-detail-tabs" role="group" aria-label="상세 보기">
      <button type="button" aria-pressed={!requests} onClick={() => setRequests(false)}>상세</button>
      <button type="button" aria-pressed={requests} onClick={() => setRequests(true)}>팀원 요청</button>
    </div>
    {requests ? <RequestPreview task={task} /> : <>
      <dl>
        <dt>담당자</dt><dd><Avatar name={assigneeNames(project, task)} />{assigneeNames(project, task)}</dd>
        <dt>마감일</dt><dd><TaskDue task={task} /></dd>
      </dl>
      <h4>내용</h4>
      <p>{task.detail}</p>
    </>}
  </section>
}

export function LandingTasks({ entries, calendar }: { entries: TaskEntry[]; calendar: boolean }) {
  const [selected, setSelected] = useState(entries[0])
  const [board, setBoard] = useState(false)
  const [panel, setPanel] = useState<'검색' | '필터' | ''>('')
  const [query, setQuery] = useState('')
  const [owner, setOwner] = useState('')
  const [status, setStatus] = useState('')
  const dialog = useRef<HTMLDialogElement>(null)
  const rows = entries.filter(({ task, project }) => (!status || laneLabel(laneOf(task)) === status) &&
    (!owner || task.assignee_ids?.includes(owner)) && searchMatches(query, task.title, task.detail ?? '', `#${task.work_number}`, assigneeNames(project, task)))
  const active = rows.includes(selected) ? selected : rows[0]
  const split = !calendar && !board
  function card(entry: TaskEntry) {
    return <TaskCard key={entry.task.id} entry={entry} view={calendar ? 'cal' : board ? 'board' : 'list'}
      preview={{ selected: split && active === entry, open: () => {
        setSelected(entry)
        if (!split || matchMedia('(max-width: 960px)').matches) dialog.current?.showModal()
      } }} />
  }
  return <div className="preview-body" data-split={split}>
    <section className="st-tasks" aria-label="할 일">
      {calendar ? <TaskCalendar scope="landing-exhibition" entries={entries} renderTask={card} /> : <>
        <div className="st-tools">
          <div className="st-views" role="group" aria-label="할 일 보기">
            <button type="button" aria-pressed={board} onClick={() => setBoard(true)}>보드</button>
            <button type="button" aria-pressed={!board} onClick={() => setBoard(false)}>목록</button>
          </div>
          {(['검색', '필터'] as const).map(label => <button key={label} type="button" aria-expanded={panel === label}
            onClick={() => setPanel(panel === label ? '' : label)}>{label}</button>)}
        </div>
        {panel === '검색' && <input type="search" aria-label="할 일 검색" placeholder="제목·내용·#번호·담당자" value={query} onChange={e => setQuery(e.target.value)} />}
        {panel === '필터' && <div className="st-line st-filters">
          <select aria-label="담당자 필터" value={owner} onChange={e => setOwner(e.target.value)}>
            <option value="">모든 담당자</option>{members.map(m => <option key={m.id}>{m.username}</option>)}
          </select>
          <select aria-label="상태 필터" value={status} onChange={e => setStatus(e.target.value)}>
            <option value="">모든 상태</option>{lanes.map(lane => <option key={lane}>{laneLabel(lane)}</option>)}
          </select>
        </div>}
        {(query || status || owner) && <div className="st-chips">
          <span>{[query, owner, status].filter(Boolean).join(' · ')} · {rows.length}건</span>
          <button type="button" onClick={() => { setQuery(''); setOwner(''); setStatus('') }}>필터 해제</button>
        </div>}
        {!rows.length ? <p className="st-empty">조건에 맞는 할 일이 없어요.</p> : board ? <div className="st-board">
          {lanes.map(lane => {
            const state = laneLabel(lane)
            const items = rows.filter(row => laneOf(row.task) === lane)
            return <section key={state} data-board-status={state} data-active="true">
              <h2>{state} <small>{items.length}</small></h2>{items.map(card)}
            </section>
          })}
        </div> : <div className="st-list" role="table" aria-label="할 일 목록">
          <div className="st-list-head" role="row">
            {['할 일', '마감', '담당자', '상태'].map(label => <span role="columnheader" key={label}>{label}</span>)}
          </div>
          {rows.map(card)}
        </div>}
      </>}
    </section>
    {split && active && <aside aria-live="polite"><Detail key={active.task.id} entry={active} /></aside>}
    <dialog ref={dialog} aria-label="할 일 상세">
      <button type="button" onClick={() => dialog.current?.close()}>닫기</button>
      {active && <Detail key={active.task.id} entry={active} />}
    </dialog>
  </div>
}
