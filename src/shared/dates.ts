export function localDateKey(date: Date) {
  return [date.getFullYear(), date.getMonth() + 1, date.getDate()].map(part => String(part).padStart(2, '0')).join('-')
}

export function shiftDay(day: string, amount: number) {
  const date = new Date(day + 'T00:00:00Z')
  date.setUTCDate(date.getUTCDate() + amount)
  return date.toISOString().slice(0, 10)
}

export function dateRangeReversed(start: string, due: string) {
  return Boolean(start && due && start > due)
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
