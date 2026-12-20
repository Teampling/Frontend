import { RequestComposer } from '../coordination/WorkCoordination'
import { Heading } from '../shared/ui/Content'
import '../coordination/coordination.css'
import '../projects/project-files.css'
import { CheckProgress } from '../submission/CheckProgress'
import { useId, useRef, useState } from 'react'
import type { Project, Task } from '../data'
import { shiftDay } from '../shared/dates'
import { Avatar } from '../shared/ui/Avatar'
import { searchMatches } from '../shared/ui/ListControls'
import { TaskCalendar } from '../tasks/TaskCalendar'
import { TaskCard, TaskDue } from '../tasks/TaskCard'
import { assigneeNames, laneLabel, laneOf, lanes, type TaskEntry } from '../tasks/model'
import { formatKoreanDate, teamDay } from '../tasks/taskDates'
import { sortTasks } from '../tasks/taskList'

const members = ['정윤서', '한지호', '김다은', '박민재'].map(username => ({ id: username, username }))
const tabs = ['할 일', '달력', '자료', '완료 점검'] as const
type Tab = typeof tabs[number]

function exampleProject(): Project {
  const today = teamDay()
  const tasks: Task[] = [
    { id: 'poster', work_number: 12, title: '전시 포스터 디자인', status: '진행 중', due: today, assignee_ids: ['한지호'], review_status: 'requested',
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

const uploads = [
  { name: '포스터_v2.pdf', order: '2번째 업로드', review: '검토 중' },
  { name: '포스터_v1.pdf', order: '1번째 업로드', review: '이전 파일' },
]

function Files() {
  const [query, setQuery] = useState('')
  const posters = uploads.filter(file => searchMatches(query, file.name, '전시 포스터 디자인'))
  const photos = searchMatches(query, '전시 사진.zip', '전시 사진 선정')
  function posterRow(file: typeof uploads[number]) {
    return <div className="resource-file">
      <strong>{file.name}</strong>
      <div className="resource-file-labels"><span>{file.order}</span><span>{file.review}</span></div>
    </div>
  }
  return <section className="project-files preview-materials">
    <Heading title="할 일에 첨부된 자료" />
    <div className="project-file-filters">
      <label>검색<input type="search" placeholder="파일명 또는 할 일 제목" value={query} onChange={e => setQuery(e.target.value)} /></label>
    </div>
    {!!posters.length && <article>
      <h3>전시 포스터 디자인</h3>
      {posterRow(posters[0])}
      {posters.length > 1 && <div className="project-file-more">
        <h4>같은 할 일의 다른 파일</h4>
        {posterRow(posters[1])}
      </div>}
    </article>}
    {photos && <article>
      <h3>전시 사진 선정</h3>
      <div className="resource-file"><strong>전시 사진.zip</strong>
        <div className="resource-file-labels"><span>승인됨</span><span data-pin="ready">완료할 파일</span></div>
      </div>
    </article>}
    {!posters.length && !photos && <p role="status">검색 결과가 없어요.</p>}
  </section>
}

const exampleChecks = [
  { title: '전시 포스터 디자인', file: uploads[0].name, note: '승인 필요', done: false },
  { title: '인쇄소에 최종본 전달', file: '인쇄용 PDF가 빠졌어요.', note: '파일 필요', done: false },
  { title: '전시 사진 선정', file: '전시 사진.zip', note: '확인 완료', done: true },
]
const checked = exampleChecks.filter(item => item.done).length
const total = exampleChecks.length

function ExampleChecklist() {
  return <ul className="feature-check-list">
    {exampleChecks.map(item => <li key={item.title} data-done={item.done || undefined}>
      <span className="feature-check-mark" aria-hidden="true">{item.done ? '✓' : ''}</span>
      <div><strong>{item.title}</strong><small>{item.file}</small></div>
      <b>{item.note}</b>
    </li>)}
  </ul>
}

function Checks({ project }: { project: Project }) {
  return <section className="submission-page">
    <h2>완료 점검</h2>
    <section className="submission-overview" aria-label="완료 요약">
      <p className="submission-conclusion">확인할 항목이 {total - checked}개 남았어요.</p>
      <CheckProgress passed={checked} total={total} />
      <dl className="submission-summary">
        <div><dt>완료 마감</dt><dd>{formatKoreanDate(shiftDay(project.due, -1))} 18:00</dd></div>
        <div><dt>완료 담당자</dt><dd>김다은 · 예비 정윤서</dd></div>
        <div><dt>진행 상태</dt><dd>{checked}/{total} 확인 완료 · <span className="submission-needs">확인 필요</span></dd></div>
        <div><dt>수동 완료 기록</dt><dd>아직 없음</dd></div>
      </dl>
      <ExampleChecklist />
    </section>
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

const weekdayShort = ['일', '월', '화', '수', '목', '금', '토']

function FeatureTasks({ entries }: { entries: TaskEntry[] }) {
  const today = teamDay()
  const rows = ['poster', 'print', 'photos'].map(id => entries.find(entry => entry.task.id === id))
    .filter((entry): entry is TaskEntry => Boolean(entry))
  const week = Array.from({ length: 7 }, (_, offset) => shiftDay(today, offset))
  const allTasks = entries.map(entry => entry.task)
  return <div className="feature-ui">
    <section className="feature-card feature-tasks-card" aria-label="할 일과 마감일 화면 예시">
      <div className="feature-head">
        <div><small>동네 기록 전시회</small><strong>할 일</strong></div>
        <span className="feature-seg" aria-hidden="true"><span>보드</span><span data-active="true">목록</span></span>
      </div>
      <ul className="feature-tasks">
        {rows.map(({ task, project }) => <li key={task.id}>
          <div className="feature-task-title"><small>#{task.work_number}</small><strong>{task.title}</strong></div>
          <div className="feature-task-meta">
            <span className="feature-assignee"><Avatar name={assigneeNames(project, task)} />{assigneeNames(project, task)}</span>
            <TaskDue task={task} />
          </div>
          <span className="preview-state" data-status={task.status}>{task.status}</span>
        </li>)}
      </ul>
      <div className="feature-week" aria-label="오늘부터 7일간의 마감일">
        <div className="feature-week-head"><span>마감일</span><span>오늘부터 7일</span></div>
        <ol>
          {week.map(day => {
            const date = new Date(day + 'T00:00:00Z')
            const due = allTasks.some(task => task.due === day)
            return <li key={day} data-today={day === today || undefined} data-due={due || undefined}>
              <span>{weekdayShort[date.getUTCDay()]}</span><b>{date.getUTCDate()}</b><i aria-hidden="true" />
            </li>
          })}
        </ol>
      </div>
    </section>
  </div>
}

function FeatureRequests() {
  return <div className="feature-ui" aria-label="팀원 요청과 첨부 자료 화면 예시">
    <section className="feature-card feature-request" aria-label="팀원 요청">
      <div className="feature-head">
        <div><small>전시 포스터 디자인</small><strong>팀원 요청</strong></div>
      </div>
      <div className="feature-kinds" aria-hidden="true"><span data-active="true">도움 요청</span><span>담당 변경 요청</span></div>
      <dl className="feature-fields">
        <div><dt>받는 팀원</dt><dd><span className="feature-assignee"><Avatar name="정윤서" />정윤서</span></dd></div>
        <div><dt>도움이 필요한 내용</dt><dd>인쇄소에 보낼 최종 PDF가 맞는지 같이 확인해 주세요.</dd></div>
      </dl>
      <p className="feature-hint">도움을 수락해도 담당자는 바뀌지 않아요.</p>
    </section>
    <section className="feature-card feature-files" aria-label="첨부 자료">
      <div className="feature-head">
        <div><small>전시 포스터 디자인</small><strong>첨부 자료</strong></div>
      </div>
      <ul className="feature-file-list">
        {uploads.map(file => <li key={file.name}>
          <div><strong>{file.name}</strong><span>{file.review}</span></div><b>{file.order}</b>
        </li>)}
      </ul>
    </section>
  </div>
}

function FeatureChecks() {
  return <div className="feature-ui" aria-label="완료 점검 화면 예시">
    <section className="feature-card feature-checks" aria-label="완료 점검">
      <div className="feature-head">
        <div><small>동네 기록 전시회</small><strong>완료 점검 <span>{checked}/{total}</span></strong></div>
      </div>
      <CheckProgress passed={checked} total={total} />
      <ExampleChecklist />
    </section>
  </div>
}

export function Landing({ onSignup }: { onSignup: (source: 'landing-hero-actions' | 'landing-closing') => void }) {
  const [tab, setTab] = useState<Tab>('할 일')
  const [project] = useState(exampleProject)
  const [entries] = useState(() => sortTasks(project.tasks.map(task => ({ project, task }))))
  function scrollToPreview() {
    const target = document.getElementById('landing-preview')
    if (!target) return
    target.querySelector<HTMLButtonElement>('.project-links [aria-pressed=true]')?.focus({ preventScroll: true })
    const reduceMotion = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches
    window.scrollTo({ top: target.getBoundingClientRect().top + window.scrollY - 20, behavior: reduceMotion ? 'auto' : 'smooth' })
  }
  return <main className="landing-main">
    <div className="landing-intro">
      <h1 id="landing-title">일은 나눠서,<span>마무리는 함께.</span></h1>
      <div className="landing-pitch">
        <p>팀 프로젝트의 담당자와 마감일을 한눈에 보고, 빠진 파일과 남은 검토를 함께 확인하세요.</p>
        <div className="landing-hero-actions">
          <button type="button" className="landing-cta is-primary" onClick={() => onSignup('landing-hero-actions')}>지금 시작하기</button>
          <button type="button" className="landing-cta is-secondary" onClick={scrollToPreview}>예시 둘러보기</button>
        </div>
      </div>
    </div>
    <section id="landing-preview" className="landing-workspace" aria-label="프로젝트 미리보기">
      <header className="studio-cover">
        <div className="cover-title"><p>프로젝트 미리보기 · 예시 데이터</p><h2>{project.name}</h2></div>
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
    <div className="landing-features">
      <section className="feature-row" aria-labelledby="feature-tasks-title">
        <div className="feature-copy">
          <h2 id="feature-tasks-title"><span className="feature-num">01</span> · 할 일과 마감일</h2>
          <p className="feature-lead">오늘 마감인 포스터, 누가 맡았지?</p>
          <p className="feature-body">목록에서 담당자와 마감일을, 달력에서 한 주의 일정을 확인하세요. 보드에서는 팀원의 검토를 기다리는 일이 ‘검토 대기’에 따로 모여요.</p>
        </div>
        <div className="feature-visual"><FeatureTasks entries={entries} /></div>
      </section>
      <section className="feature-row is-reversed" aria-labelledby="feature-requests-title">
        <div className="feature-copy">
          <h2 id="feature-requests-title"><span className="feature-num">02</span> · 팀원 요청과 첨부 자료</h2>
          <p className="feature-lead">같이 볼 일과 넘겨줄 일을 구분하세요.</p>
          <p className="feature-body">도움 요청을 수락해도 담당자는 그대로예요. 담당 변경 요청을 수락한 팀원은 그 일을 넘겨받아요. 자료 탭에서는 같은 할 일의 파일을 업로드 순서와 검토 상태로 구분할 수 있어요.</p>
        </div>
        <div className="feature-visual"><FeatureRequests /></div>
      </section>
      <section className="feature-row" aria-labelledby="feature-checks-title">
        <div className="feature-copy">
          <h2 id="feature-checks-title"><span className="feature-num">03</span> · 마감 전 완료 점검</h2>
          <p className="feature-lead">파일을 올렸어도 승인이 남아 있을 수 있어요.</p>
          <p className="feature-body">팀장이 완료 조건을 정하면 연결된 파일의 형식이나 검토 승인 여부를 확인할 수 있어요. 모든 조건을 충족하면 완료 담당자나 예비 담당자가 최종 기록을 남겨요.</p>
        </div>
        <div className="feature-visual"><FeatureChecks /></div>
      </section>
    </div>
    <section className="landing-closing" aria-labelledby="landing-closing-title">
      <h2 id="landing-closing-title">우리 팀의 첫 할 일을 정해 보세요.</h2>
      <button type="button" className="landing-cta is-primary" onClick={() => onSignup('landing-closing')}>회원가입하고 시작하기</button>
    </section>
  </main>
}
