export function localDateKey(date: Date) {
  return [date.getFullYear(), date.getMonth() + 1, date.getDate()].map(part => String(part).padStart(2, '0')).join('-')
}

export function dateRangeReversed(start: string, due: string) {
  return Boolean(start && due && start > due)
}
