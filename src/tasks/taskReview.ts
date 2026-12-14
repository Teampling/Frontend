import type { Activity, WorkEvent } from '../api/work'
import type { Task } from '../data'

export function orderedActivity(events: readonly WorkEvent[]) {
  return [...events].sort((a, b) => Date.parse(a.created_at) - Date.parse(b.created_at))
}

export function reviewSnapshot(data: Activity) {
  const events = orderedActivity(data.events)
  const index = events.findIndex(event => event.kind === 'request' && event.id === data.review_request_id)
  if (index < 0) return undefined
  const request = events[index]
  const earlier = events.slice(0, index).reverse()
  return {
    request,
    result: request.version == null ? undefined : earlier.find(event => event.kind === 'result' && event.version === request.version),
    changes: earlier.find(event => event.kind === 'changes'),
  }
}

export function reviewUrl(value: string | null | undefined) {
  if (!value) return undefined
  try {
    const url = new URL(value)
    if (['https:', 'http:'].includes(url.protocol) && !url.username && !url.password) return url.href
  } catch { /* Ignore malformed stored links. */ }
}

export function reviewSource(snapshot: ReturnType<typeof reviewSnapshot>) {
  const request = snapshot?.request
  const url = request?.url ?? snapshot?.result?.url
  const text = snapshot?.result?.body.trim()
  const missingVersion = request?.version != null && !snapshot?.result
  return {
    attachment: request?.attachment_id,
    hasLink: Boolean(url),
    link: reviewUrl(url),
    text,
    available: !missingVersion && Boolean(request?.attachment_id || url || text),
  }
}

export function canApproveSource(source: ReturnType<typeof reviewSource>, fileReady: boolean, linkConfirmed: boolean) {
  return source.available && (!source.attachment || fileReady) && (!source.hasLink || Boolean(source.link && linkConfirmed))
}

export function taskLabel(task: Task & { work_number?: number }, fallback: string) {
  const number = task.work_number
  return typeof number === 'number' && Number.isSafeInteger(number) && number > 0 ? `#${number}` : fallback
}

export function reviewLabel(task: Task) {
  switch (task.review_status) {
    case 'requested': return '검토 대기'
    case 'changes': return '보완 요청'
    case 'approved': return '검토 완료'
  }
}
