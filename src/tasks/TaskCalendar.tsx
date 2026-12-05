import type { ReactNode } from 'react'
import { localDateKey } from '../shared/dates'
import { useListState } from '../shared/storage'
import { Empty } from '../shared/ui/Content'
import type { TaskEntry } from './model'

export function TaskCalendar({ entries, scope, renderTask }: { entries: TaskEntry[]; scope: string; renderTask: (entry: TaskEntry) => ReactNode }) {
  const today = localDateKey(new Date())
  const [selected, setSelected] = useListState(scope + '-calendar-date', today)
  const [year, month, day] = selected.split('-').map(Number)
  const first = new Date(year, month - 1, 1)
  const count = new Date(year, month, 0).getDate()
  const byDate = new Map<string, TaskEntry[]>()
  for (const entry of entries) {
    const date = entry.task.due || ''
    const group = byDate.get(date) ?? []
    group.push(entry)
    byDate.set(date, group)
  }
  const selectedTasks = byDate.get(selected) ?? []
  const noDate = byDate.get('') ?? []
  return <section className="task-calendar" aria-label="업무 마감 달력">
    <div className="calendar-header">
      <h3 aria-live="polite">{year}년 {month}월</h3>
      <div className="calendar-actions">
        <button type="button" aria-label="이전 달" onClick={() => setSelected(localDateKey(new Date(year, month - 2, 1)))}>‹</button>
        <button type="button" onClick={() => setSelected(today)}>오늘</button>
        <button type="button" aria-label="다음 달" onClick={() => setSelected(localDateKey(new Date(year, month, 1)))}>›</button>
      </div>
    </div>
    <div className="calendar-days">
      {['일', '월', '화', '수', '목', '금', '토'].map(name => <span className="calendar-weekday" key={name}>{name}</span>)}
      {Array.from({ length: first.getDay() }, (_, index) => <span className="calendar-gap" key={'blank-' + index} aria-hidden="true" />)}
      {Array.from({ length: count }, (_, index) => {
        const date = localDateKey(new Date(year, month - 1, index + 1))
        const tasks = byDate.get(date)?.length ?? 0
        return <button key={date} type="button" className="calendar-day" aria-pressed={date === selected}
          aria-current={date === today ? 'date' : undefined} aria-label={`${month}월 ${index + 1}일, 업무 ${tasks}건`}
          onClick={() => setSelected(date)}>
          <span>{index + 1}</span>{tasks > 0 && <small>{tasks}건</small>}
        </button>
      })}
    </div>
    <section className="calendar-agenda">
      <h3>{month}월 {day}일 마감 <small>{selectedTasks.length}건</small></h3>
      {selectedTasks.length ? <div className="task-list">{selectedTasks.map(renderTask)}</div> : <Empty>이 날 마감하는 업무가 없어요.</Empty>}
    </section>
    {noDate.length > 0 && <details className="calendar-agenda"><summary>마감일 없는 업무 · {noDate.length}건</summary><div className="task-list">{noDate.map(renderTask)}</div></details>}
  </section>
}
