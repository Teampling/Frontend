import { apiRequest, jsonRequest } from '../api/client'
import type { Evidence } from './evidence'

export type Person = { id: string; name: string }
export type Work = {
  id: string; title: string; end_date: string; state: 'planned' | 'doing' | 'done'; assignee_ids: string[]
  can_edit_dependencies: boolean; blocked: boolean; overdue: boolean
}
export type Request = {
  id: string; work_id: string; sender_id: string; recipient_id: string; kind: 'help' | 'transfer'
  status: 'pending' | 'accepted' | 'declined' | 'cancelled' | 'stale'
  progress: string; working_material: string; remaining: string; next_availability: string
  created_at?: string
}
export type Offline = {
  id: string; owner_id: string; reviewer_id: string; title: string; summary: string
  status: 'pending' | 'confirmed' | 'correction'; correction: string; version: number
}
export type Snapshot = {
  works: Work[]; people: Person[]; requests: Request[]; offline: Offline[]; evidence: Evidence[]
  dependencies: { work_id: string; upstream_id: string }[]
}

export type Save = (path: string, method: string, input?: unknown, refreshWork?: boolean, successMessage?: string) => Promise<boolean>

export function coordinationApi(projectId: string, suffix = '', method = 'GET', input?: unknown, signal?: AbortSignal) {
  return apiRequest<Snapshot>(`/project/${encodeURIComponent(projectId)}/coordination${suffix}`, {
    ...jsonRequest(method, input), signal, cache: 'no-store',
  })
}

export type InboxItem = {
  id: string; kind: Request['kind']; status: 'pending' | 'accepted'; sender_name: string
  project_id: string; project_name: string; work_id: string; work_title: string; assignee_names: string[]
}

export function readInbox(signal: AbortSignal) {
  return apiRequest<InboxItem[]>('/coordination/inbox', { signal, cache: 'no-store' })
}
