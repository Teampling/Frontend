import type { WorkEvent } from '../api/work'
import { reviewUrl } from '../tasks/taskReview'

export const statuses = { open: 'open', responded: 'responded', resolved: 'resolved' } as const
export type IssueStatus = keyof typeof statuses

const materialKinds = new Set(['request', 'attachment', 'result'])

export function safeRevisionUrl(value?: string | null): string | undefined {
  if (!value || !/^https?:\/\//i.test(value) || /[\\\x00-\x20\x7f]/.test(value)) return
  return reviewUrl(value)
}

function timestamp(value: string) {
  // Date truncates fractional seconds to milliseconds. Preserve the database's tie-breaking precision.
  const fraction = value.match(/\.(\d+)(?=Z|[+-])/i)?.[1] ?? ''
  return Date.parse(value) * 1000 + Number(fraction.padEnd(6, '0').slice(3, 6))
}

export function compareEvents(left: WorkEvent, right: WorkEvent) {
  const difference = timestamp(left.created_at) - timestamp(right.created_at)
  return difference || (left.id < right.id ? -1 : Number(left.id > right.id))
}

export function reviewEvents(events: WorkEvent[]) {
  return events.filter(event => materialKinds.has(event.kind)).sort((a, b) => compareEvents(b, a))
}

export function responseEvents(events: WorkEvent[], previous: WorkEvent, owner: string) {
  return events.filter(event => event.actor_id === owner
    && (event.kind === 'result' || (event.kind === 'attachment' && event.attachment_id))
    && compareEvents(event, previous) > 0).sort((a, b) => compareEvents(b, a))
}

export function eventLabel(event: WorkEvent) {
  const label = event.kind === 'request' ? '검토 요청' : event.kind === 'attachment' ? '첨부파일' : '결과'
  const summary = event.filename || event.body.trim().slice(0, 45) || event.url
  return [label + (event.version ? ' v' + event.version : ''), summary, new Date(event.created_at).toLocaleString('ko-KR', {
    timeZone: 'Asia/Seoul', month: 'numeric', day: 'numeric', hour: '2-digit', minute: '2-digit',
  })].filter(Boolean).join(' · ')
}

export function hasOpenRevisions(issues: { status: IssueStatus }[]) {
  return issues.some(issue => issue.status !== statuses.resolved)
}
