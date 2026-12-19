import { RequestComposer } from '../coordination/WorkCoordination'
import { Heading } from '../shared/ui/Content'
import '../coordination/coordination.css'
import '../projects/project-files.css'
import '../submission/submission.css'
import { useId, useRef, useState } from 'react'
import { statuses, type Project, type Task } from '../data'
import { shiftDay } from '../shared/dates'
import { Avatar } from '../shared/ui/Avatar'
import { searchMatches } from '../shared/ui/ListControls'
import { TaskCalendar } from '../tasks/TaskCalendar'
import { TaskCard, TaskDue } from '../tasks/TaskCard'
import { assigneeNames, type TaskEntry } from '../tasks/model'
import { formatKoreanDate, teamDay } from '../tasks/taskDates'
import { sortTasks } from '../tasks/taskList'

const members = ['정윤서', '한지호', '김다은', '박민재'].map(username => ({ id: username, username }))
const tabs = ['할 일', '달력', '자료', '완료 점검'] as const
type Tab = typeof tabs[number]

function exampleProject(): Project {
  const today = teamDay()
  const tasks: Task[] = [
    { id: 'poster', work_number: 12, title: '전시 포스터 디자인', status: '진행 중', due: today, assignee_ids: ['한지호'],
      detail: '입구에 붙일 A2 포스터예요. 전시 시간과 찾아오는 길을 넣어 주세요.' },
    { id: 'caption', work_number: 13, title: '작품 설명문 교정', status: '진행 중', due: shiftDay(today, 2), assignee_ids: ['정윤서'],
      detail: '사진마다 촬영 장소와 연도를 확인하고 설명문을 두 줄 이내로 줄여요.' },
    { id: 'print', work_number: 14, title: '인쇄소에 최종본 전달', status: '할 일', due: shiftDay(today, 3), assignee_ids: ['김다은'],
      detail: '인쇄용 PDF를 모아 인쇄소에 보내고 수령 일정을 알려 주세요.' },
    { id: 'space', work_number: 15, title: '전시장 동선 점검', status: '할 일', due: shiftDay(today, 5), assignee_ids: ['박민재'],
      detail: '입구부터 출구까지 걸어 보면서 안내판 위치를 정해요.' },
    { id: 'photos', work_number: 11, title: '전시 사진 선정', status: '완료', due: shiftDay(today, -1), assignee_ids: ['정윤서'],
      detail: '참여 작가들과 함께 골목 풍경 사진 12장을 골랐어요.' },
  ]
  return { id: 'exhibition', name: '동네 기록 전시회', description: '', due: shiftDay(today, 7), favorite: false,
    member_records: members, members: members.map(m => m.id), tasks, invitations: [], notices: [], rooms: [] }
}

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

function Files() {
  const [versions, setVersions] = useState(false)
  const [query, setQuery] = useState('')
  const poster = searchMatches(query, '포스터_v2.pdf', '전시 포스터 디자인')
  const older = !poster && searchMatches(query, '포스터_v1.pdf')
  const photos = searchMatches(query, '전시 사진.zip', '전시 사진 선정')
  return <section className="project-files preview-materials">
    <Heading title="할 일에 첨부된 자료" />
    <div className="project-file-filters">
      <label>검색<input type="search" placeholder="파일명 또는 할 일 제목" value={query} onChange={e => setQuery(e.target.value)} /></label>
    </div>
    {poster && <div className="resource-file">
      <div><strong>포스터_v2.pdf</strong><div className="resource-file-labels"><span>최신 버전</span></div></div>
      <span>전시 포스터 디자인 · 한지호</span>
      <button type="button" aria-expanded={versions} onClick={() => setVersions(!versions)}>이전 버전 {versions ? '닫기' : '보기'}</button>
    </div>}
    {((poster && versions) || older) &&
      <div className="resource-file"><strong>포스터_v1.pdf</strong><span>이전 버전 · 한지호</span></div>}
    {photos && <div className="resource-file">
      <div><strong>전시 사진.zip</strong><div className="resource-file-labels"><span data-pin="ready">완료할 파일</span></div></div>
      <span>전시 사진 선정 · 정윤서</span>
    </div>}
    {!poster && !older && !photos && <p role="status">검색 결과가 없어요.</p>}
  </section>
}

function Checks({ project }: { project: Project }) {
  return <section className="submission-page">
    <h2>완료 점검</h2>
    <section className="submission-overview" aria-label="완료 요약">
      <p className="submission-conclusion">확인 필요한 항목이 2개 있어요.</p>
      <dl className="submission-summary">
        <div><dt>완료 마감</dt><dd>{formatKoreanDate(project.due)}</dd></div>
        <div><dt>완료 담당자</dt><dd>김다은 · 예비 정윤서</dd></div>
        <div><dt>진행 상태</dt><dd>1/3 확인 완료 · <span className="submission-needs">확인 필요</span></dd></div>
      </dl>
    </section>
    <div className="preview-materials">
      <div className="resource-file"><strong>전시 사진 선정</strong><span>전시 사진.zip</span><b className="submission-ready">파일 확인</b></div>
      <div className="resource-file"><strong>전시 포스터 디자인</strong><span>포스터_v2.pdf</span><b className="submission-needs">최종본 확인 필요</b></div>
      <div className="resource-file"><strong>인쇄소에 최종본 전달</strong><span>인쇄용 PDF가 빠졌어요.</span><b className="submission-needs">파일 필요</b></div>
    </div>
  </section>
}

function Tasks({ entries, calendar }: { entries: TaskEntry[]; calendar: boolean }) {
  const [selected, setSelected] = useState(entries[0])
  const [board, setBoard] = useState(false)
  const [panel, setPanel] = useState<'검색' | '필터' | ''>('')
  const [query, setQuery] = useState('')
  const [owner, setOwner] = useState('')
  const [status, setStatus] = useState('')
  const dialog = useRef<HTMLDialogElement>(null)
  const rows = entries.filter(({ task, project }) => (!status || task.status === status) &&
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
            <option value="">모든 상태</option>{statuses.map(s => <option key={s}>{s}</option>)}
          </select>
        </div>}
        {(query || status || owner) && <div className="st-chips">
          <span>{[query, owner, status].filter(Boolean).join(' · ')} · {rows.length}건</span>
          <button type="button" onClick={() => { setQuery(''); setOwner(''); setStatus('') }}>필터 해제</button>
        </div>}
        {!rows.length ? <p className="st-empty">조건에 맞는 할 일이 없어요.</p> : board ? <div className="st-board">
          {statuses.map(state => <section key={state} data-board-status={state} data-active="true">
            <h2>{state}</h2>{rows.filter(row => row.task.status === state).map(card)}
          </section>)}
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

export function Landing() {
  const [tab, setTab] = useState<Tab>('할 일')
  const [project] = useState(exampleProject)
  const [entries] = useState(() => sortTasks(project.tasks.map(task => ({ project, task }))))
  return <main className="landing-main">
    <div className="landing-intro">
      <h1 id="landing-title">우리 팀 프로젝트, <span>어디까지 왔지?</span></h1>
      <p>누가 어떤 일을 맡았는지 살펴보고, 마감 전에 빠진 자료를 확인해 보세요.</p>
    </div>
    <section className="landing-workspace" aria-label="프로젝트 미리보기">
      <header className="studio-cover">
        <div className="cover-title"><p>프로젝트 미리보기</p><h2>{project.name}</h2></div>
        <div className="cover-info">
          <span className="cover-members" aria-label="팀원 4명">{members.map(m => <Avatar key={m.id} name={m.username} />)}</span>
          <span>프로젝트 종료 {formatKoreanDate(project.due)}</span>
        </div>
      </header>
      <nav className="project-links" aria-label="프로젝트 메뉴">
        {tabs.map(label => <button key={label} type="button" aria-pressed={tab === label} onClick={() => setTab(label)}>{label}</button>)}
      </nav>
      <div className="project-space">
        {tab === '자료' ? <Files /> : tab === '완료 점검' ? <Checks project={project} /> : <Tasks key={tab} calendar={tab === '달력'} entries={entries} />}
      </div>
    </section>
  </main>
}
