type NoticeRow = { projectId: string; notice: { id: string; created_at?: string } }
export function recentNotices<T extends NoticeRow>(rows: T[]) {
  const timestamp = (item: T) => Date.parse(item.notice.created_at ?? '') || 0
  return [...rows].sort((a, b) => timestamp(b) - timestamp(a) || a.notice.id.localeCompare(b.notice.id)).slice(0, 4)
}

export function rankProjects<T extends { id: string; favorite?: boolean }>(projects: T[], recent: string[]) {
  const weight = (id: string) => recent.includes(id) ? recent.indexOf(id) : recent.length
  return [...projects].sort((a, b) => Number(!!b.favorite) - Number(!!a.favorite) || weight(a.id) - weight(b.id))
}

export function assignment(task: { author_id?: string; assignee_ids?: string[] }, user: string) {
  if (task.assignee_ids?.includes(user)) return 'mine'
  if (task.author_id !== user) return null
  return task.assignee_ids?.length ? 'sent' : 'unassigned'
}

export function workIsRelevant(task: Parameters<typeof assignment>[0] & { reviewer_id?: string | null; review_status?: string }, user: string) {
  return assignment(task, user) !== null || (task.review_status === 'requested' && task.reviewer_id === user)
}

export function shiftDay(day: string, amount: number) {
  const date = new Date(day + 'T00:00:00Z')
  date.setUTCDate(date.getUTCDate() + amount)
  return date.toISOString().slice(0, 10)
}

export function parts(text: string) {
  const result: { text: string; href?: string; host?: string }[] = []
  let offset = 0
  for (const match of text.matchAll(/\bhttps?:\/\/[^\s<>"']+/gi)) {
    let value = match[0].replace(/[.,;:!?。，！？]+$/u, '')
    const extra = value.split(')').length - value.split('(').length
    if (extra > 0) value = value.slice(0, value.length - Math.min(extra, value.match(/\)+$/)?.[0].length ?? 0))
    try {
      const url = new URL(value)
      if (url.username || url.password) continue
      if (match.index > offset) result.push({ text: text.slice(offset, match.index) })
      result.push({ text: value, href: url.href, host: url.host })
      offset = match.index + value.length
    } catch { /* Leave malformed URLs as ordinary text. */ }
  }
  if (offset < text.length) result.push({ text: text.slice(offset) })
  return result
}
