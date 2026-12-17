import type { Task } from '../data'
import { deadlineInfo } from '../shared/deadlines'

const kst = new Intl.DateTimeFormat('sv-SE', { timeZone: 'Asia/Seoul', year: 'numeric', month: '2-digit', day: '2-digit' })

export function teamDay(value: string | Date = new Date()) {
  if (typeof value === 'string' && value.length === 10) return value
  return kst.format(new Date(value))
}
const kstTime = new Intl.DateTimeFormat('en-GB', { timeZone: 'Asia/Seoul', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' })

export function teamTime(value: string) {
  return kstTime.format(new Date(value))
}

const weekdays = ['일', '월', '화', '수', '목', '금', '토']

// One date shape everywhere: "12월 25일 (금)" or "12월 25일 (금) 19:00" (한국 시간).
// The year is shown only when it differs from the current Seoul year.
export function formatKoreanDate(value: string, options: { time?: boolean } = {}) {
  const day = teamDay(value)
  if (!/^\d{4}-\d{2}-\d{2}$/.test(day)) return value
  const [year, month, date] = day.split('-').map(Number)
  const weekday = weekdays[new Date(Date.UTC(year, month - 1, date)).getUTCDay()]
  const yearPrefix = year === Number(teamDay().slice(0, 4)) ? '' : `${year}년 `
  const base = `${yearPrefix}${month}월 ${date}일 (${weekday})`
  return options.time && value.includes('T') ? `${base} ${teamTime(value)}` : base
}

export function timedEnd(task: Pick<Task, 'all_day' | 'end_date'>) {
  const end = task.end_date
  return !task.all_day && end?.includes('T') && Number.isFinite(Date.parse(end)) ? end : undefined
}

export function taskDeadline(task: Pick<Task, 'due' | 'status' | 'all_day' | 'end_date'>, now = new Date()) {
  if (task.status === '완료') return null
  const info = deadlineInfo(task.due, new Date(teamDay(now) + 'T12:00:00'))
  const end = timedEnd(task)
  if (info?.kind === 'today' && end && Date.parse(end) < now.getTime()) {
    return { ...info, kind: 'overdue' as const, label: '마감 지남' }
  }
  return info
}

const kstClock = new Intl.DateTimeFormat('en-GB', {
  timeZone: 'Asia/Seoul', hour: '2-digit', minute: '2-digit', second: '2-digit', hourCycle: 'h23',
})

export type TimedPlan = { start: string; due: string; startTime?: string; dueTime?: string; allDay?: boolean }

function changedTime(day: string, time: string | undefined, original: string) {
  const clock = kstClock.format(new Date(original))
  const sameTime = !time || time === clock.slice(0, 5)
  if (day === teamDay(original) && sameTime) return undefined
  return day + 'T' + (sameTime ? clock : time + ':00') + '+09:00'
}

export function timedDateChanges(task: Pick<Task, 'start_date' | 'due' | 'end_date'> & { start_at?: string }, plan: TimedPlan) {
  const start = task.start_at && changedTime(plan.start, plan.startTime, task.start_at)
  const end = task.end_date && changedTime(plan.due, plan.dueTime, task.end_date)
  return { ...(start && { start_date: start }), ...(end && { end_date: end }) }
}

export function planDates({ start, due, startTime, dueTime, allDay }: TimedPlan) {
  const all_day = allDay ?? (!startTime && !dueTime)
  return {
    all_day,
    start_date: start + 'T' + (all_day ? '00:00:00' : (startTime || '00:00') + ':00') + '+09:00',
    end_date: due + 'T' + (all_day || !dueTime ? '23:59:59' : dueTime + ':00') + '+09:00',
  }
}
