import type { Activity, ExpectedMaterial, WorkEvent } from '../api/work'
import type { Project, Task } from '../data'
import { isKnownProjectMember } from '../shared/project'

export function waitingForActiveReviewer(work: Pick<Task, 'review_status' | 'reviewer_id'>, project: Project) {
  if (work.review_status !== 'requested') return false
  return !project.member_records || Boolean(work.reviewer_id && isKnownProjectMember(project, work.reviewer_id))
}

export type ComposeKind = 'comment' | 'result' | 'request'
export type ReviewTarget = { material: ExpectedMaterial; headId: string | null }
type Draft = { body: string; url: string; reviewer: string; target?: ReviewTarget }
type Drafts = Record<ComposeKind, Draft>
const emptyDraft = (): Draft => ({ body: '', url: '', reviewer: '' })

export const emptyActivityDrafts = (): Drafts => ({ comment: emptyDraft(), result: emptyDraft(), request: emptyDraft() })
export const updateActivityDraft = (drafts: Drafts, kind: ComposeKind, patch: Partial<Draft>): Drafts =>
  ({ ...drafts, [kind]: { ...drafts[kind], ...patch } })
export const clearActivityDraft = (drafts: Drafts, kind: ComposeKind): Drafts => ({ ...drafts, [kind]: emptyDraft() })

type DraftOperation = { key: string; kind: ComposeKind; draft: Draft }
type DraftEntry = { drafts: Drafts; operation?: DraftOperation }

// A draft object is one revision, even if a later edit restores identical text.
export function createActivityDraftStore() {
  const entries = new Map<string, DraftEntry>()
  const listeners = new Set<() => void>()
  const empty: DraftEntry = { drafts: emptyActivityDrafts() }
  const get = (key: string) => entries.get(key) ?? empty
  const hasDraft = (draft: Draft) => Boolean(draft.body || draft.url || draft.reviewer)
  const notify = () => listeners.forEach(listener => listener())
  function set(key: string, entry: DraftEntry) {
    if (entry.operation || Object.values(entry.drafts).some(hasDraft)) entries.set(key, entry)
    else entries.delete(key)
    notify()
  }
  return {
    get,
    empty: () => empty,
    subscribe(listener: () => void) { listeners.add(listener); return () => { listeners.delete(listener) } },
    edit(key: string, kind: ComposeKind, patch: Partial<Draft>) {
      const entry = get(key)
      set(key, { ...entry, drafts: updateActivityDraft(entry.drafts, kind, patch) })
    },
    begin(key: string, kind: ComposeKind, draft: Draft) {
      const entry = get(key)
      if (entry.operation || entry.drafts[kind] !== draft || !hasDraft(draft)) return
      const operation = { key, kind, draft }
      set(key, { ...entry, operation })
      return operation
    },
    finish(operation: DraftOperation, success: boolean) {
      const { key, kind, draft } = operation
      const entry = get(key)
      if (entry.operation !== operation) return
      const drafts = success && entry.drafts[kind] === draft ? clearActivityDraft(entry.drafts, kind) : entry.drafts
      set(key, { drafts })
    },
    discardResults(key: string) {
      const entry = get(key)
      if (hasDraft(entry.drafts.result) || hasDraft(entry.drafts.request)) {
        set(key, { ...entry, drafts: clearActivityDraft(clearActivityDraft(entry.drafts, 'result'), 'request') })
      }
    },
    forget(key: string) { if (entries.delete(key)) notify() },
    clear() { entries.clear(); notify() },
  }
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

export function orderedActivity(events: readonly WorkEvent[]) {
  return [...events].sort(compareEvents)
}

export function expectedMaterial(events: readonly WorkEvent[]): ExpectedMaterial {
  const latest = orderedActivity(events).reverse()
  return { result_event_id: latest.find(event => event.kind === 'result')?.id ?? null,
    attachment_event_id: latest.find(event => event.kind === 'attachment')?.id ?? null }
}

export function currentChange(events: readonly WorkEvent[]) {
  const last = orderedActivity(events).reverse().find(event =>
    ['changes', 'approve', 'attachment', 'result', 'request'].includes(event.kind))
  return last?.kind === 'changes' ? last : undefined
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
