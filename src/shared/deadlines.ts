export type DeadlineInfo = {
  days: number
  kind: 'overdue' | 'today' | 'upcoming'
  label: string
  dateLabel: string
  fullLabel: string
}

const dayMs = 86_400_000

// Encode calendar dates at UTC midnight so local clock changes don't affect day counts.
function calendarDay(year: number, month: number, day: number) {
  const date = new Date(0)
  date.setUTCFullYear(year, month - 1, day)
  return date
}

export function deadlineInfo(due: string | null | undefined, now = new Date()): DeadlineInfo | null {
  if (!due || !/^\d{4}-\d{2}-\d{2}$/.test(due)) return null
  const [year, month, day] = due.split('-').map(Number)
  const date = calendarDay(year, month, day)
  if (date.getUTCFullYear() !== year || date.getUTCMonth() !== month - 1 || date.getUTCDate() !== day) return null
  const today = calendarDay(now.getFullYear(), now.getMonth() + 1, now.getDate())
  const days = (date.getTime() - today.getTime()) / dayMs
  const dateLabel = formatDayLabel(due)
  const info = days < 0 ? { days, kind: 'overdue' as const, label: `${-days}일 지남` }
    : days === 0 ? { days, kind: 'today' as const, label: '오늘 마감' }
    : { days, kind: 'upcoming' as const, label: days === 1 ? '내일 마감' : `${days}일 뒤` }
  return { ...info, dateLabel, fullLabel: `${dateLabel} · ${info.label}` }
}

type DeadlineTask = { due?: string | null; status: string }
type DatedItem<T> = { item: T; deadline: DeadlineInfo }

export function prioritizeDeadlines<T>(items: readonly T[], getTask: (item: T) => DeadlineTask, now = new Date()) {
  const attention: DatedItem<T>[] = []
  const upcoming: DatedItem<T>[] = []
  for (const item of items) {
    const task = getTask(item)
    if (task.status === '완료') continue
    const deadline = deadlineInfo(task.due, now)
    if (deadline) (deadline.kind === 'upcoming' ? upcoming : attention).push({ item, deadline })
  }
  const byDay = (a: DatedItem<T>, b: DatedItem<T>) => a.deadline.days - b.deadline.days
  return { attention: attention.sort(byDay), upcoming: upcoming.sort(byDay) }
}

export function previewAttention<T>(attention: readonly DatedItem<T>[], limit: number) {
  const rows = attention.slice(0, Math.max(0, limit))
  if (!rows.length || rows.some(({ deadline }) => deadline.kind === 'today')) return rows
  const today = attention.find(({ deadline }) => deadline.kind === 'today')
  if (today) rows[rows.length - 1] = today
  return rows
}

// Keep these labels in sync with the other shared date module; both are imported directly by tests.
const weekdays = ['일', '월', '화', '수', '목', '금', '토']

// Calendar dates are read in UTC so the label never shifts with the viewer's timezone.
export function formatDayLabel(day: string, withYear = false) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(day)) return day
  const date = new Date(day + 'T00:00:00Z')
  if (Number.isNaN(date.getTime()) || date.toISOString().slice(0, 10) !== day) return day
  const label = `${date.getUTCMonth() + 1}월 ${date.getUTCDate()}일 (${weekdays[date.getUTCDay()]})`
  return withYear ? `${date.getUTCFullYear()}년 ${label}` : label
}

// Timestamps are shown on the team's clock (Asia/Seoul), matching notice and file times.
export function formatDateTimeLabel(value: string) {
  const date = new Date(value)
  if (Number.isNaN(date.getTime())) return value
  const parts = new Intl.DateTimeFormat('ko-KR', {
    timeZone: 'Asia/Seoul', year: 'numeric', month: 'numeric', day: 'numeric',
    weekday: 'short', hour: 'numeric', minute: '2-digit', hour12: true,
  }).formatToParts(date)
  const part = (type: string) => parts.find(item => item.type === type)?.value ?? ''
  return `${part('month')}월 ${part('day')}일 (${part('weekday')}) ${part('dayPeriod')} ${part('hour')}:${part('minute')}`
}
