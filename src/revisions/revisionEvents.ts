import type { WorkEvent } from '../api/work'
import { formatDateTimeLabel } from '../shared/deadlines'
import { compareEvents, reviewUrl } from '../tasks/taskReview'

export const statuses = { open: 'open', responded: 'responded', resolved: 'resolved' } as const
export type IssueStatus = keyof typeof statuses

const materialKinds = new Set(['request', 'attachment', 'result'])

export function safeRevisionUrl(value?: string | null): string | undefined {
  if (!value || !/^https?:\/\//i.test(value) || /[\\\x00-\x20\x7f]/.test(value)) return
  return reviewUrl(value)
}

export { compareEvents }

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
  const host = event.url ? safeRevisionUrl(event.url) : undefined
  const summary = event.filename || event.body.trim().slice(0, 45) ||
    (host ? (() => { try { return new URL(host).hostname } catch { return undefined } })() : undefined)
  return [label + (event.version ? ` · ${event.version}번째 버전` : ''), summary,
    formatDateTimeLabel(event.created_at)].filter(Boolean).join(' · ')
}

type RevisionState = { status: IssueStatus; required?: boolean }

export function requiredRemaining(issues: RevisionState[]) {
  return issues.filter(issue => issue.required !== false && issue.status !== statuses.resolved).length
}

export function awaitingRequiredResponse(issues: RevisionState[]) {
  return issues.filter(issue => issue.required !== false && issue.status === statuses.open).length
}

export function hasOpenRevisions(issues: RevisionState[]) {
  return requiredRemaining(issues) > 0
}

// A request pins the latest upload and result. Only offer genuinely different older material.
export function revisionSources(events: WorkEvent[], request: WorkEvent) {
  const files = new Set([request.attachment_id])
  const older = reviewEvents(events).filter(event => {
    if (compareEvents(event, request) >= 0) return false
    if (event.kind === 'result') return event.version !== request.version
    if (event.kind !== 'attachment' || !event.attachment_id || files.has(event.attachment_id)) return false
    files.add(event.attachment_id)
    return true
  })
  return [request, ...older]
}
