import { useState, type ReactNode } from 'react'
import { Icon } from '../shared/ui/Icon'
import { useListState } from '../shared/storage'
import type { TaskEntry } from './model'
import { shiftDay } from '../shared/dates'
import { formatKoreanDate, taskDeadline, teamDay } from './taskDates'
import { orderMyTasks } from './taskList'
import './taskCalendar.css'

const weekdays = ['일', '월', '화', '수', '목', '금', '토']
const weekday = (key: string) => new Date(key + 'T00:00:00Z').getUTCDay()
const pretty = (key: string) => `${Number(key.slice(5, 7))}월 ${Number(key.slice(8))}일`

function dayCounts(rows: TaskEntry[]) {
  const done = rows.filter(({ task }) => task.status === '완료').length
  const late = rows.filter(({ task }) => taskDeadline(task)?.kind === 'overdue').length
  const open = rows.length - done
  return { done, late, open, upcoming: open - late }
}

function WeekHeading({ date, today, rows }: { date: string; today: string; rows: TaskEntry[] }) {
  const { done, late, upcoming } = dayCounts(rows)
  return <h3>
    <time dateTime={date} aria-current={date === today ? 'date' : undefined}>
      {formatKoreanDate(date)}{date === today && <span>오늘</span>}
    </time>
    <small>
      {!rows.length && '마감 없음'}
      {late > 0 && <span className="st-week-late">지연 {late}건</span>}
      {upcoming > 0 && <span>예정 {upcoming}건</span>}
      {done > 0 && <span>완료 {done}건</span>}
    </small>
  </h3>
}

export function TaskCalendar({ entries, scope, renderTask, searching }: {
  entries: TaskEntry[]; scope: string; renderTask: (entry: TaskEntry) => ReactNode; searching?: boolean
}) {
  const today = teamDay()
  const [pinned, storePinned] = useListState(scope + '-calendar-date', '')
  // A date saved on an earlier visit must not strand the calendar in the past.
  const [picked, setPicked] = useState(false)
  const selected = pinned && (picked || pinned >= today) ? pinned : today
  const setSelected = (date: string) => { setPicked(true); storePinned(date) }
  const [week, setWeek] = useListState(scope + '-week', typeof matchMedia === 'function' && matchMedia('(max-width: 680px)').matches)
  const [includeDone, setIncludeDone] = useListState(scope + '-done', true)
  const [year, month] = selected.split('-').map(Number)
  const first = selected.slice(0, 8) + '01'
  const count = new Date(Date.UTC(year, month, 0)).getUTCDate()
  const sunday = shiftDay(selected, -weekday(selected))
  const agenda = week ? Array.from({ length: 7 }, (_, i) => shiftDay(sunday, i)) : [selected]
  const byDate = new Map<string, TaskEntry[]>()
  for (const entry of orderMyTasks(entries)) {
    if (!includeDone && entry.task.status === '완료') continue
    const date = entry.task.due || ''
    const group = byDate.get(date) ?? []
    group.push(entry)
    byDate.set(date, group)
  }
  function step(direction: number) {
    setSelected(week ? shiftDay(selected, 7 * direction) : shiftDay(first, direction < 0 ? -1 : count))
  }
  const undated = byDate.get('')
  const noDue = undated && <section className="st-no-due">
    <h3>마감일 없는 할 일 <small>{undated.length}건</small></h3>
    {undated.map(renderTask)}
  </section>
  const dates = searching ? [...byDate.keys()].filter(Boolean).sort() : agenda
  return <section className="st-calendar" data-week={week} aria-label="할 일 마감 달력">
    <div className="st-calendar-tools">
      <div className="st-line">
        <button aria-pressed={week} onClick={() => setWeek(true)}>주간</button>
        <button aria-pressed={!week} onClick={() => setWeek(false)}>월간</button>
        <label><input type="checkbox" checked={includeDone} onChange={e => setIncludeDone(e.target.checked)} />완료 포함</label>
      </div>
      <div className="st-line">
        <h3 aria-live="polite">{week ? `${pretty(sunday)} – ${pretty(agenda[6])}` : `${year}년 ${month}월`}</h3>
        <button aria-label={week ? '이전 주' : '이전 달'} onClick={() => step(-1)}><Icon name="left" /></button>
        <button onClick={() => setSelected('')}>오늘</button>
        <button aria-label={week ? '다음 주' : '다음 달'} onClick={() => step(1)}><Icon name="right" /></button>
      </div>
    </div>
    {searching && <p className="st-search-help" role="status">
      {!includeDone && !byDate.size && entries.length > 0
        ? '검색 결과에 완료된 할 일만 있어요. ‘완료 포함’을 선택해 보세요.'
        : '검색 결과가 있는 날짜만 아래에 보여줘요.'}
    </p>}
    {!week && <div className="st-month">
      {weekdays.map(name => <span key={name}>{name}</span>)}
      {Array.from({ length: weekday(first) }, (_, i) => <span key={'blank-' + i} />)}
      {Array.from({ length: count }, (_, index) => {
        const date = shiftDay(first, index)
        const rows = byDate.get(date) ?? []
        const { done, late, open, upcoming } = dayCounts(rows)
        return <button key={date} aria-pressed={date === selected} aria-current={date === today ? 'date' : undefined}
          aria-label={`${pretty(date)}, 미완료 ${open}건, 지연 ${late}건, 완료 ${done}건`} onClick={() => setSelected(date)}>
          <span>{index + 1}</span>{date === today && <small>오늘</small>}
          {late > 0 && <b data-late={true}>!{late}건</b>}
          {upcoming > 0 && <b data-late={false}>{upcoming}건</b>}
          {done > 0 && <small>✓ {done}</small>}
        </button>
      })}
    </div>}
    {!week && noDue}
    {dates.map(date => {
      const rows = byDate.get(date) ?? []
      if (week) return <section key={date} className="st-week-day" data-empty={!rows.length}>
        <WeekHeading date={date} today={today} rows={rows} />
        {rows.length > 0 && <div>{rows.map(renderTask)}</div>}
      </section>
      return <section key={date}>
        <h3>{date === today ? '오늘 · ' : ''}{pretty(date)} ({weekdays[weekday(date)]}) <small>{rows.length ? `${rows.length}건` : '마감 없음'}</small></h3>
        {rows.map(renderTask)}
      </section>
    })}
    {week && noDue}
  </section>
}
