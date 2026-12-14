import { apiBlob, apiRequest, jsonRequest } from '../api/client'
import type { ConditionFields } from './rules'

export type Condition = ConditionFields & {
  id: string
  work_id: string | null
  event_id: string | null
}
export type Plan = {
  source: string
  source_verified: boolean
  deadline: string
  submitter_id: string
  backup_id: string | null
  destination: string
  conditions: Condition[]
}
export type Candidate = {
  work_id: string
  event_id: string
  title: string
  kind: 'file' | 'link'
  filename: string | null
  size: number | null
  url: string | null
  version: number | null
  issue: string | null
}
type Check = {
  id: string
  issue: string | null
  token: string
  can_confirm: boolean
  confirmed_by_me: boolean
  confirmed_count: number
  required_count: number
}
export type Status = {
  plan: Plan | null
  revision: number
  members: string[]
  can_edit: boolean
  can_report: boolean
  can_download: boolean
  ready: boolean
  snapshot: string
  candidates: Candidate[]
  checks: Check[]
  report: { actor_id: string; created_at: string; note: string; current: boolean } | null
}
export type Request = {
  read: (signal?: AbortSignal) => Promise<Status>
  save: (plan: Plan, revision: number, signal?: AbortSignal) => Promise<Status>
  confirm: (check: Check, signal?: AbortSignal) => Promise<Status>
  report: (snapshot: string, note: string, signal?: AbortSignal) => Promise<Status>
  zip: (snapshot: string, signal?: AbortSignal) => Promise<Blob>
}
export function submissionApi(projectId: string): Request {
  const path = `/project/${encodeURIComponent(projectId)}/submission`
  return {
    read: signal => apiRequest<Status>(path, { signal, cache: 'no-store' }),
    save: (plan, revision, signal) => apiRequest<Status>(path, { ...jsonRequest('PUT', { ...plan, revision }), signal }),
    confirm: (check, signal) => apiRequest<Status>(`${path}/conditions/${check.id}/confirmation`,
      { ...jsonRequest('PUT', { token: check.token, confirmed: !check.confirmed_by_me }), signal }),
    report: (token, note, signal) => apiRequest<Status>(path + '/report', { ...jsonRequest('POST', { token, note }), signal }),
    zip: (snapshot, signal) => apiBlob(path + '/files.zip?' + new URLSearchParams({ snapshot }), signal),
  }
}
