import { apiRequest, jsonRequest } from '../api/client'
import type { WorkEvent } from '../api/work'
import type { IssueStatus } from './revisionEvents'

export type Issue = {
  required: boolean
  id: string; reviewer_id: string; owner_id: string; page: number; region: string
  requested_change: string; status: IssueStatus; revision: number
  response_page: number | null; changed_location: string | null; created_at: string
  source: WorkEvent; response: WorkEvent | null
}

export type NewIssue = {
  required: boolean
  source_event_id: string; expected_head_id: string; owner_id: string
  page: number; region: string; requested_change: string
}
export type IssueUpdate = { revision: number } & (
  | { action: 'respond'; response_event_id: string; response_page: number; changed_location: string }
  | { action: 'transfer_owner'; owner_id: string }
  | { action: 'resolve' | 'reopen' }
)

export function revisionApi(projectId: string, taskId: string) {
  const path = `/project/${encodeURIComponent(projectId)}/work/${encodeURIComponent(taskId)}/revisions`
  return {
    list: (signal?: AbortSignal) => apiRequest<Issue[]>(path, { signal, cache: 'no-store' }),
    create: (data: NewIssue, signal?: AbortSignal) => apiRequest<Issue>(path, { ...jsonRequest('POST', data), signal }),
    update: (id: string, data: IssueUpdate, signal?: AbortSignal) =>
      apiRequest<Issue>(path + '/' + encodeURIComponent(id), { ...jsonRequest('PATCH', data), signal }),
  }
}
