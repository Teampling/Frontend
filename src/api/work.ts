import { workStates } from '../data'
import type { Status, Task } from '../data'
import { localDateKey } from '../shared/dates'
import { apiList, apiRequest, jsonRequest } from './client'

type WorkState = (typeof workStates)[Status]
type WorkInput = {
  title: string
  detail: string
  start_date: string
  end_date: string
  state: WorkState
  assignee_ids: string[]
}
type WorkDto = WorkInput & { id: string; project_id: string; author_id: string }
export type ProjectTask = Task & { project_id: string }

const statusLabels: Record<WorkState, Status> = { planned: '할 일', doing: '진행 중', done: '완료' }

function toTask(work: WorkDto): ProjectTask {
  const end = localDateKey(new Date(work.end_date))
  return { ...work, start_date: localDateKey(new Date(work.start_date)), end_date: end, due: end, status: statusLabels[work.state] }
}

export async function listProjectWork(projectId: string): Promise<Task[]> {
  return (await apiList<WorkDto>(`/project/${projectId}/work`)).map(toTask)
}

export async function listMyWork(): Promise<ProjectTask[]> {
  return (await apiList<WorkDto>('/work/me')).map(toTask)
}

export function createWork(projectId: string, input: WorkInput) {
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
