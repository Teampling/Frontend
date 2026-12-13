import { workStates } from '../data'
import type { Status, Task } from '../data'
import { teamDay } from '../tasks/taskDates'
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
export type ProjectTask = Task & { project_id: string }

const statusLabels: Record<WorkState, Status> = { planned: '할 일', doing: '진행 중', done: '완료' }

function toTask(work: WorkDto): ProjectTask {
  return { ...work, start_date: teamDay(work.start_date), due: teamDay(work.end_date), status: statusLabels[work.state] }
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
export type TaskPlan = { title: string; detail: string; ids: string[]; start: string; due: string }

export function savePlan(projectId: string, plan: TaskPlan, task?: Task, source?: Task['source_message_id']) {
  const { title, detail, ids, start, due } = plan
  const dates = { all_day: true, start_date: start + 'T00:00:00+09:00', end_date: due + 'T23:59:59+09:00' }
  if (!task) return createWork(projectId, {
    title, detail, assignee_ids: ids, state: 'planned', ...dates, ...(source && { source_message_id: source }),
  })
  // Don't resend a stale state or turn an existing timed deadline into a date-only one on unrelated edits.
  const changes: Partial<WorkInput> = {}
  if (title !== task.title) changes.title = title
  if (detail !== task.detail) changes.detail = detail
  if (ids.join() !== (task.assignee_ids ?? []).join()) changes.assignee_ids = ids
  if (start !== task.start_date || due !== task.due) Object.assign(changes, dates)
  return Object.keys(changes).length ? updateWork(projectId, task.id, changes) : Promise.resolve()
}
export type ActivityInput = {
  body: string; url?: string; reviewer_id?: string
} & (
  | { kind: 'comment' | 'result' | 'request'; review_request_id?: never }
  | { kind: 'approve' | 'changes'; review_request_id: string }
)
export type WorkEvent = {
  id: string; kind: string; actor_id: string; created_at: string; body: string
  url?: string | null; filename?: string | null; content_type?: string | null; version?: number | null
  reviewer_id?: string | null; attachment_id?: string | null
}
export type CheckItem = { id?: string; text: string; done: boolean }
export type Activity = { events: WorkEvent[]; checklist: CheckItem[]; review_request_id: string | null }

const path = (p: string, w: string) => `/project/${p}/work/${w}`

export function getActivity(p: string, w: string) {
  return apiRequest<Activity>(path(p, w) + '/activity')
}
export function postActivity(p: string, w: string, input: ActivityInput) {
  return apiRequest<unknown>(path(p, w) + '/activity', jsonRequest('POST', input))
}
export function putChecklist(p: string, w: string, items: CheckItem[]) {
  return apiRequest<unknown>(path(p, w) + '/checklist', jsonRequest('PUT', { items: items.map(({ text, done }) => ({ text, done })) }))
}
export async function uploadAttachment(p: string, w: string, file: File) {
  if (file.size > 5 * 1024 * 1024) throw new Error('최대 5MB까지 첨부할 수 있어요.')
  const body = new FormData()
  body.set('file', file)
  return apiRequest<unknown>(path(p, w) + '/attachments', { method: 'POST', body })
}
export function getAttachment(p: string, w: string, id: string) {
  return apiBlob(`${path(p, w)}/attachments/${encodeURIComponent(id)}`)
}
export function handoverWork(p: string, w: string) {
  return apiRequest<unknown>(path(p, w) + '/handover', { method: 'POST' })
}
