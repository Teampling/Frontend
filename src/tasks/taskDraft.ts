import type { TaskPlan } from '../api/work'
import type { Task } from '../data'
import { teamDay, teamTime, timedEnd, type TimedPlan } from './taskDates'

// Controls show minutes, but changing the date can also rewrite the stored seconds.
type Snapshot = TaskPlan & { instants?: string }
export function taskPlan(task: Task & { start_at?: string }): Snapshot {
  const end = timedEnd(task)
  return {
    title: task.title, detail: task.detail ?? '', ids: task.assignee_ids ?? [],
    start: task.start_date || teamDay(), due: task.due, allDay: !end,
    startTime: task.start_at ? teamTime(task.start_at) : !end ? '00:00' : undefined,
    dueTime: end ? teamTime(end) : undefined,
    instants: end && task.start_at ? `${Date.parse(task.start_at)}/${Date.parse(end)}` : undefined,
  }
}

type Edit<T> = { base: T | null; value: T }
export type TaskEdits = {
  title?: Edit<string>
  detail?: Edit<string>
  ids?: Edit<string[]>
  schedule?: Edit<TimedPlan> & { instants?: string }
}

function schedule({ start, due, allDay, startTime, dueTime }: TaskPlan): TimedPlan {
  return { start, due, allDay, startTime, dueTime }
}

export function sameIds(a: string[], b: string[]) {
  return a.length === b.length && a.every(id => b.includes(id))
}

function sameSchedule(a: TimedPlan, b: TimedPlan) {
  return a.start === b.start && a.due === b.due && a.allDay === b.allDay &&
    (a.allDay || (a.startTime === b.startTime && a.dueTime === b.dueTime))
}

// Old snapshots have no baseline: never guess which differences the user intended.
export function legacyEdits(current: TaskPlan, draft: TaskPlan, canAssign: boolean): TaskEdits {
  const edits = changePlan(current, {}, { ...draft, ids: canAssign ? draft.ids : current.ids })
  for (const edit of Object.values(edits)) if (edit) edit.base = null
  return edits
}

export function applyEdits(current: TaskPlan, edits: TaskEdits): TaskPlan {
  return {
    title: edits.title?.value ?? current.title,
    detail: edits.detail?.value ?? current.detail,
    ids: edits.ids?.value ?? current.ids,
    ...(edits.schedule?.value ?? schedule(current)),
  }
}

// Keep the original comparison point for each edited group, including after a remount.
export function changePlan(current: Snapshot, edits: TaskEdits, change: Partial<TaskPlan>): TaskEdits {
  const next = { ...edits }
  const { title, detail, ids, ...dates } = change
  if (title !== undefined) next.title = update(current.title, edits.title, title)
  if (detail !== undefined) next.detail = update(current.detail, edits.detail, detail)
  if (ids) next.ids = update(current.ids, edits.ids, ids, sameIds)
  if (Object.keys(dates).length) {
    const base = schedule(current)
    const edit = update(base, edits.schedule, { ...(edits.schedule?.value ?? base), ...dates }, sameSchedule)
    next.schedule = edit && { ...edit, instants: edits.schedule ? edits.schedule.instants : current.instants }
  }
  return next
}

function conflicts<T>(current: T, edit: Edit<T> | undefined, same: (a: T, b: T) => boolean = Object.is) {
  return edit && (edit.base === null || !same(current, edit.base)) && !same(current, edit.value)
}

export function planConflicts(current: Snapshot, edits: TaskEdits) {
  const groups: (keyof TaskEdits)[] = []
  if (conflicts(current.title, edits.title)) groups.push('title')
  if (conflicts(current.detail, edits.detail)) groups.push('detail')
  if (conflicts(current.ids, edits.ids, sameIds)) groups.push('ids')
  const dates = edits.schedule
  if (dates && !sameSchedule(current, dates.value) &&
    (!dates.base || !sameSchedule(current, dates.base) || current.instants !== dates.instants)) groups.push('schedule')
  return groups
}

export function resolveEdit(current: Snapshot, edits: TaskEdits, group: keyof TaskEdits, keep: boolean) {
  const next = { ...edits }
  delete next[group]
  if (!keep) return next
  const plan = applyEdits(current, edits)
  return changePlan(current, next, group === 'schedule' ? schedule(plan) : { [group]: plan[group] })
}

function update<T>(current: T, edit: Edit<T> | undefined, value: T, same: (a: T, b: T) => boolean = Object.is) {
  const base = edit ? edit.base : current
  return same(value, current) ? undefined : { base, value }
}
