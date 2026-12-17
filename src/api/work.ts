import { workStates } from '../data'
import { sameIds } from '../tasks/taskDraft'
import type { Status, Task } from '../data'
import { planDates, teamDay, timedDateChanges, timedEnd, type TimedPlan } from '../tasks/taskDates'
import { attachmentError, attachmentMime, pdfPreflight } from '../tasks/taskAttachments'
import { apiBlob, apiList, apiRequest, jsonRequest } from './client'

type WorkState = (typeof workStates)[Status]
type WorkInput = {
  title: string
  detail: string
  start_date: string
  end_date: string
  all_day?: boolean
  state: WorkState
  assignee_ids: string[]
}
type WorkDto = WorkInput & Omit<Task, 'status' | 'due'> & { project_id: string; author_id: string }
export type ProjectTask = Task & { project_id: string; start_at?: string }

const statusLabels: Record<WorkState, Status> = { planned: '할 일', doing: '진행 중', done: '완료' }

function toTask(work: WorkDto): ProjectTask {
  return { ...work, start_at: work.start_date, start_date: teamDay(work.start_date), due: teamDay(work.end_date), status: statusLabels[work.state] }
}

export async function getWork(projectId: string, workId: string, signal: AbortSignal) {
  return toTask(await apiRequest<WorkDto>(`/project/${projectId}/work/${workId}`, { cache: 'no-store', signal }))
}

export async function listProjectWork(projectId: string): Promise<Task[]> {
  return (await apiList<WorkDto>(`/project/${projectId}/work`)).map(toTask)
}

export async function listMyWork(onPage?: (tasks: ProjectTask[]) => void, signal?: AbortSignal): Promise<ProjectTask[]> {
  return (await apiList<WorkDto>('/work/me?relation=all', { size: onPage ? 40 : 100, signal,
    onPage: onPage && (rows => onPage(rows.map(toTask))),
  })).map(toTask)
}

export function createWork(projectId: string, input: WorkInput & { source_message_id?: Task['source_message_id'] }) {
  return apiRequest<WorkDto>(`/project/${projectId}/work`, jsonRequest('POST', { ...input, project_id: projectId }))
}

export function updateWork(projectId: string, workId: string, input: Partial<WorkInput>) {
  return apiRequest<WorkDto>(`/project/${projectId}/work/${workId}`, jsonRequest('PATCH', input))
}

export function changeWorkStatus(projectId: string, workId: string, status: Status) {
  return updateWork(projectId, workId, { state: workStates[status] })
}

export function deleteWork(projectId: string, workId: string) {
  return apiRequest<null>(`/project/${projectId}/work/${workId}`, { method: 'DELETE' })
}
export type TaskPlan = { title: string; detail: string; ids: string[] } & TimedPlan

export function savePlan(projectId: string, plan: TaskPlan, task?: Task & { start_at?: string }, source?: Task['source_message_id'], actorId?: string) {
  const { title, detail, ids, start, due } = plan
  const legacyTimed = Boolean(task && timedEnd(task))
  const allDay = plan.allDay ?? !(legacyTimed || plan.startTime || plan.dueTime)
  const dates = planDates({ ...plan, allDay })
  if (!task) return createWork(projectId, {
    title, detail, assignee_ids: ids, state: 'planned', ...dates, ...(source && { source_message_id: source }),
  })
  // Don't resend a stale state or turn an existing timed deadline into a date-only one on unrelated edits.
  const changes: Partial<WorkInput> = {}
  if (title !== task.title) changes.title = title
  if (detail !== (task.detail ?? '')) changes.detail = detail
  if (actorId && actorId === task.author_id && !sameIds(ids, task.assignee_ids ?? [])) changes.assignee_ids = ids
  if (legacyTimed && !dates.all_day) {
    Object.assign(changes, timedDateChanges(task, plan))
  } else if (legacyTimed || !dates.all_day || start !== task.start_date || due !== task.due) {
    Object.assign(changes, dates)
  }
  return Object.keys(changes).length ? updateWork(projectId, task.id, changes) : Promise.resolve()
}
export type ExpectedMaterial = { result_event_id: string | null; attachment_event_id: string | null }
export type ActivityInput = { body: string; url?: string } & (
  | { kind: 'comment' | 'result'; review_request_id?: never; expected_material?: never; reviewer_id?: never }
  | { kind: 'request'; review_request_id?: never; expected_material: ExpectedMaterial; reviewer_id: string }
  | { kind: 'approve' | 'changes'; review_request_id: string; expected_material?: never; reviewer_id?: never }
)
export type WorkEvent = {
  id: string; kind: string; actor_id: string; created_at: string; body: string
  url?: string | null; filename?: string | null; content_type?: string | null; version?: number | null
  reviewer_id?: string | null; attachment_id?: string | null
}
export type CheckItem = { id?: string; text: string; done: boolean }
export type Activity = { events: WorkEvent[]; checklist: CheckItem[]; review_request_id: string | null }

const path = (p: string, w: string) => `/project/${p}/work/${w}`

export function getActivity(p: string, w: string, signal?: AbortSignal) {
  return apiRequest<Activity>(path(p, w) + '/activity', signal ? { signal, cache: 'no-store' } : undefined)
}
export function postActivity(p: string, w: string, input: ActivityInput) {
  return apiRequest<unknown>(path(p, w) + '/activity', jsonRequest('POST', input))
}
export function putChecklist(p: string, w: string, items: CheckItem[], expectedItems?: CheckItem[]) {
  return apiRequest<unknown>(path(p, w) + '/checklist', jsonRequest('PUT', {
    items: items.map(({ text, done }) => ({ text, done })), expected_items: expectedItems,
  }))
}
export async function uploadAttachment(p: string, w: string, file: File) {
  const mime = attachmentMime(file.name)
  const error = attachmentError(file) || (mime === 'application/pdf' ? await pdfPreflight(file) : '')
  if (error) throw new Error(error)
  const body = new FormData()
  body.set('file', file.type === mime ? file : file.slice(0, file.size, mime), file.name)
  return apiRequest<unknown>(path(p, w) + '/attachments', { method: 'POST', body })
}
export function getAttachment(p: string, w: string, id: string) {
  return apiBlob(`${path(p, w)}/attachments/${encodeURIComponent(id)}`)
}
export function handoverWork(p: string, w: string) {
  return apiRequest<unknown>(path(p, w) + '/handover', { method: 'POST' })
}
