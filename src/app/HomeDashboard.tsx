import { useState } from 'react'
import type { Notice, Project } from '../data'
import { listProjectMembers } from '../api/projects'
import { NoticeReceipt } from '../notices/NoticeReceipt'
import { PersonalInbox } from '../coordination/PersonalInbox'
import { projectDeadlineLabel } from '../projects/projectDeadline'
import { projectUrl, type RouteLinkClick } from '../shared/navigation'
import { formatDayLabel, shiftDay } from '../shared/dates'
import { rankProjects } from '../shared/studio'
import { assignment, needsReview } from '../tasks/taskList'
import { readStored, useListState } from '../shared/storage'
import { Banner, themeFor } from '../shared/ui/Banner'
import { Icon } from '../shared/ui/Icon'
import { LoadingSkeleton } from '../shared/ui/LoadingSkeleton'
import { TaskEditor } from '../tasks/TaskEditor'
import { TaskDue } from '../tasks/TaskCard'
import { TaskThumbnail } from '../tasks/TaskThumbnail'
import { laneOf, memberLabel, reviewWaiting, taskLinkId, taskStatusLabel, taskUrl, type TaskEntry } from '../tasks/model'
import { useProjectFeed } from './useProjectFeed'
import './home-deadlines.css'

type Props = {
  projects: Project[]; mine: TaskEntry[]; workLoading: boolean; onOpen: RouteLinkClick
  notices: { projectId: string; notice: Notice }[]; noticesLoading: boolean; noticesError: string
  retryNotices: () => Promise<void>; memberId: string; today: string; reload: () => Promise<void>
}

export function NewTask({ projects, reload }: Pick<Props, 'projects' | 'reload'>) {
  const [selected, setSelected] = useState('')
  const [open, setOpen] = useState(false)
  const [refreshError, setRefreshError] = useState(false)
  const project = projects.find(item => item.id === selected)
  const members = useProjectFeed(project?.id ?? '', listProjectMembers)
  if (!projects.length) return <a className="primary desk-add" href="#projects/new"><Icon name="plus" /> 새 프로젝트 만들기</a>
  return <>
    <button type="button" className="primary desk-add" aria-expanded={open} onClick={() => {
      setRefreshError(false)
      if (!open && projects.length === 1) setSelected(projects[0].id)
      setOpen(value => !value)
    }}><Icon name="plus" /> {open ? '할 일 추가 닫기' : '할 일 추가'}</button>
    {refreshError && <p role="alert">할 일을 저장했지만 목록을 새로 불러오지 못했어요. <button type="button" onClick={() => {
      void reload().then(() => setRefreshError(false)).catch(() => {})
    }}>할 일 목록 다시 불러오기</button></p>}
    {open && <div className="new-task-wrap">
      <label>저장할 프로젝트 (필수) <select value={project?.id ?? ''} onChange={e => setSelected(e.target.value)}>
        <option value="" disabled>프로젝트를 선택해 주세요</option>
        {projects.map(p => <option key={p.id} value={p.id}>{p.name}</option>)}
      </select></label>
      {members.loading && <p role="status">팀원 확인 중…</p>}
      {!!members.failed.length && <p role="alert">팀원을 불러오지 못했어요. <button onClick={members.retry}>팀원 다시 불러오기</button></p>}
      {!project ? <><p className="muted">프로젝트를 먼저 선택하면 할 일을 입력할 수 있어요.</p>
        <button type="button" onClick={() => setOpen(false)}>닫기</button></>
        : !members.results.has(project.id) ? <><p className="muted">{members.failed.length ? '팀원을 불러온 뒤에 할 일을 입력할 수 있어요.' : '팀원을 확인한 뒤에 할 일을 입력할 수 있어요.'}</p>
          <button type="button" onClick={() => setOpen(false)}>닫기</button></> :
        <TaskEditor key={project.id} project={{ ...project, member_records: members.results.get(project.id) }} onClose={() => setOpen(false)}
          onSaved={async () => { setOpen(false); setSelected(''); try { await reload() } catch { setRefreshError(true) } }} />}
    </div>}
  </>
}

const filters = { mine: '내가 맡은 일', sent: '내가 부탁한 일', unassigned: '담당 지정 필요', review: '내가 검토할 일' }
const emptyByFilter = { mine: '내 담당 일이', sent: '내가 부탁한 일이', unassigned: '담당을 정해야 할 일이', review: '내가 검토할 일이' }
const days = ['일', '월', '화', '수', '목', '금', '토']

export function HomeDashboard({ projects, mine, workLoading, onOpen, notices, noticesLoading, noticesError,
  retryNotices, memberId, today, reload }: Props) {
  const [filter, setFilter] = useListState<keyof typeof filters>('desk-role-' + memberId, 'mine')
  const [day, setDay] = useListState('desk-date-' + memberId + '-' + today, today)
  const recent = readStored<string[]>('recent-' + memberId, [])
  const ranked = rankProjects(projects, Array.isArray(recent) ? recent : [])
  const [expanded, setExpanded] = useListState<Record<string, number>>('desk-limits-' + memberId + '-' + today, {})
  const [reviewOpen, setReviewOpen] = useListState('desk-review-' + memberId, false)
  const reviews = filter === 'review' ? [] : mine.filter(({ task }) => needsReview(task, memberId))
    .sort((a, b) => Number(b.task.due === today) - Number(a.task.due === today) || a.task.due.localeCompare(b.task.due))
  const dueToday = reviews.filter(({ task }) => task.due === today).length
  const reviewListedAbove = reviews.some(({ task }) => task.due === day && assignment(task, memberId) === filter)
  const reviewLabel = dueToday ? `오늘 내가 검토할 일 ${dueToday}개${reviews.length > dueToday ? ` · 전체 ${reviews.length}개` : ''}`
    : `내가 검토할 일 ${reviews.length}개`
  const pending = mine.filter(({ task }) => task.status !== '완료' && (filter === 'review'
    ? needsReview(task, memberId) : !needsReview(task, memberId) && assignment(task, memberId) === filter))
    .sort((a, b) => a.task.due.localeCompare(b.task.due))
  const first = shiftDay(day, -new Date(day).getUTCDay())
  const dateLabel = (date: string) => formatDayLabel(date, date.slice(0, 4) !== today.slice(0, 4))
  const selected = pending.filter(({ task }) => task.due === day)
  // Looking back starts at the selected date; otherwise keep all overdue work in view.
  const overdue = day < today ? [] : pending.filter(({ task }) => task.due && task.due < today)
  const afterSelection = shiftDay(day, 1)
  const betweenStart = day > today ? today : afterSelection
  const betweenEnd = shiftDay(day > today ? day : today, -1)
  const between = pending.filter(({ task }) => task.due >= betweenStart && task.due <= betweenEnd)
  const betweenLabel = day > today
    ? (betweenStart === betweenEnd ? '오늘 마감' : `오늘부터 ${dateLabel(betweenEnd)}까지 마감`)
    : (betweenStart === betweenEnd ? '어제 마감' : `${dateLabel(betweenStart)}부터 어제까지 마감`)
  const laterStart = day < today ? today : afterSelection
  const later = pending.filter(({ task }) => task.due >= laterStart)
  const relativeStart = day < today ? '오늘' : day === today ? '내일' : ''
  const laterLabel = `${relativeStart || dateLabel(laterStart)}부터 마감`
  function rows(items: TaskEntry[], group: string) {
    const key = `${day}/${filter}/${group}`
    const limit = expanded[key] ?? 6
    return <>{items.slice(0, limit).map(({ task, project }) => {
      const others = task.assignee_ids?.filter(id => id !== memberId).map(id => memberLabel(project, id)).join(', ')
      return <a key={task.id} className="desk-task" data-banner={themeFor(project)} href={taskUrl(project, task)} id={taskLinkId(project, task)} onClick={onOpen}>
        {task.preview_id ? <TaskThumbnail projectId={project.id} workId={task.id} attachmentId={task.preview_id} /> : <i aria-hidden="true" data-state={laneOf(task)} />}
        <span><strong>{task.title}</strong><small><i className="project-dot" />{project.name} · {taskStatusLabel(task)}{others && ` · ${others}`}</small></span>
        <TaskDue task={task} />
      </a>
    })}
      {limit < items.length && <button className="desk-more" type="button"
        onClick={() => setExpanded(values => ({ ...values, [key]: limit + 6 }))}>
        {group} 더 보기 · {`${limit} / ${items.length}`}
      </button>}
    </>
  }
  if (!projects.length) return <section className="first-project">
    <Banner project={{ id: '', banner: 'loop' }} />
    <h2>첫 프로젝트를 시작해 보세요.</h2><a href="#projects/new">새 프로젝트 만들기 <Icon name="arrow" /></a>
    <p>초대받았나요? 초대 메일의 링크를 열거나, 알림에서 초대를 확인해 주세요.</p>
    <a href="#notifications">초대 알림 확인하기 <Icon name="arrow" /></a>
  </section>
  return <div className="desk">
    <PersonalInbox key={memberId} projects={projects} showPending onOpen={onOpen} />
    <div className="desk-title"><h2>내 일정</h2><span aria-live="polite">{day.slice(0, 4)}년 {Number(day.slice(5, 7))}월</span>
      <button aria-label="이전 주" onClick={() => setDay(shiftDay(day, -7))}><Icon name="left" /></button>
      <button aria-label="다음 주" onClick={() => setDay(shiftDay(day, 7))}><Icon name="right" /></button>
      {day !== today && <button onClick={() => setDay(today)}>오늘</button>}
      <NewTask projects={ranked} reload={reload} />
    </div>
    <p className="muted week-legend">점 하나가 그날 마감하는 할 일 하나예요. 색은 프로젝트를 구분해요.</p>
    <div className="week-strip" aria-label="주간 마감 일정">{days.map((label, i) => {
      const key = shiftDay(first, i)
      const due = pending.filter(({ task }) => task.due === key)
      return <button key={key} data-weekday={i === 0 ? 'sun' : i === 6 ? 'sat' : undefined} aria-pressed={key === day} aria-current={key === today ? 'date' : undefined}
        aria-label={`${dateLabel(key)} ${label}요일 미완료 ${due.length}건`} onClick={() => setDay(key)}>
        <strong>{Number(key.slice(-2))}</strong>{label}{key === today && <b>오늘</b>}
        <span>{due.slice(0,4).map(({ task, project }) => <i key={task.id} className="project-dot" data-banner={themeFor(project)} />)}
          {due.length > 4 && <b className="week-more">+{due.length - 4}</b>}</span>
      </button>
    })}</div>
    {reviews.length === 1 && <a className="review-inbox" onClick={onOpen} id="review-pending"
      href={taskUrl(reviews[0].project, reviews[0].task)}><strong>{reviewLabel}</strong>
      <span>{reviews[0].task.title} · {reviewWaiting}</span><TaskDue task={reviews[0].task} /><Icon name="right" /></a>}
    {reviews.length > 1 && <section className="review-inbox-list" aria-label="내가 검토할 일">
      <h3>{reviewLabel}</h3>
      {reviews.slice(0, reviewOpen ? reviews.length : 3).map(({ task, project }) => <a className="review-inbox" key={task.id} id={taskLinkId(project, task)}
        href={taskUrl(project, task)} onClick={onOpen}><span>{project.name} · {task.title} · {reviewWaiting}</span><TaskDue task={task} /></a>)}
      {reviews.length > 3 && <button type="button" className="desk-more" aria-expanded={reviewOpen}
        onClick={() => setReviewOpen(!reviewOpen)}>{reviewOpen ? '세 건만 보기' : `검토할 일 ${reviews.length - 3}개 더 보기`}</button>}
    </section>}
    <div className="desk-columns"><section className="desk-deadlines">
      <div className="desk-heading">
        <div><h2>{day === today ? '오늘 마감' : `${dateLabel(day)} 마감`}</h2>{day === today && <small>{dateLabel(day)}</small>}</div>
        <label className="desk-filter">보기 기준
          <select value={filter} onChange={e => setFilter(e.target.value as keyof typeof filters)}>
            {Object.entries(filters).map(([id, name]) => <option key={id} value={id}>{name}</option>)}
          </select></label></div>
      {workLoading && !mine.length ? <LoadingSkeleton label="내 할 일 확인 중" /> : <>
        {selected.length ? rows(selected, '선택한 날') : <p className="muted">
          {reviewListedAbove && '위의 검토할 일 외에 '}{day === today ? '오늘' : '이날'} 마감하는 {emptyByFilter[filter]} 없어요.
        </p>}
        {overdue.length > 0 && <><h3 className="late-heading">기한이 지난 일 · {overdue.length}개</h3>{rows(overdue, '기한이 지난 일')}</>}
        {between.length > 0 && <><h3 className={day < today ? 'late-heading' : undefined}>{betweenLabel} · {between.length}개</h3>{rows(between, betweenLabel)}</>}
        <div className="desk-heading next">
          <div><h2>다가오는 마감</h2><small>{relativeStart && `${relativeStart} `}{dateLabel(laterStart)}부터 · {later.length}개</small></div>
          <a href="#tasks/all">전체 보기 <Icon name="right" size={15} /></a>
        </div>
        {later.length ? rows(later, laterLabel) : <p className="muted">{laterLabel}하는 {emptyByFilter[filter]} 없어요.</p>}
      </>}
    </section><aside>
      <div className="desk-heading"><h2>내 프로젝트</h2><a href="#projects">전체 보기 <Icon name="right" size={15} /></a></div>
      {ranked.slice(0, 3).map(project => <a key={project.id} className="cover-tile" data-banner={themeFor(project)} id={'desk-' + project.id} onClick={onOpen} href={projectUrl(project)}>
        <Banner project={project} /><strong>{project.name}</strong><span>{project.favorite ? '고정 · ' : ''}{project.leader_id === memberId ? '팀장' : '팀원'}</span>
        <span>{projectDeadlineLabel(project)}</span>
      </a>)}
      <h3>최근 공지</h3>
      {noticesError && <p role="alert">{noticesError} <button onClick={retryNotices}>공지 다시 불러오기</button></p>}
      {!notices.length && !noticesError && <small>{noticesLoading ? '공지 확인 중…' : <>등록된 공지가 없어요. <a href="#projects">프로젝트에서 공지 쓰기</a></>}</small>}
      {notices.map(({projectId, notice}) => <a key={notice.id} className="desk-note" id={'notice-link-' + projectId + '/' + notice.id}
        href={`#project/${projectId}/notices/${notice.id}`} onClick={onOpen}>
        <small>{projects.find(p => p.id === projectId)?.name}</small>
        <NoticeReceipt item={notice} />
        <strong>{notice.title}</strong>
      </a>)}
    </aside></div>
  </div>
}
