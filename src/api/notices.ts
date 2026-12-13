import type { Notice } from '../data'
import { apiList, apiRequest, jsonRequest } from './client'

type NoticeInput = { title: string; detail: string; pinned: boolean; requires_ack: boolean }

export function listProjectNotices(projectId: string): Promise<Notice[]> {
  return apiList<Notice>(`/project/${projectId}/notice`)
}

export async function saveNotice(projectId: string, input: NoticeInput, noticeId?: string) {
  const path = `/project/${projectId}/notice`
  if (noticeId) return apiRequest<Notice>(`${path}/${noticeId}`, jsonRequest('PATCH', input))
  return apiRequest<Notice>(path, jsonRequest('POST', { ...input, project_id: projectId }))
}

export function deleteNotice(projectId: string, noticeId: string) {
  return apiRequest<null>(`/project/${projectId}/notice/${noticeId}`, { method: 'DELETE' })
}
export function acknowledge(projectId: string, notice: Notice) {
  const query = new URLSearchParams({ content_revision: String(notice.content_revision) })
  return apiRequest<Notice>(`/project/${projectId}/notice/${notice.id}/ack?${query}`, { method: 'POST' })
}

export function remind(projectId: string, id: string) {
  return apiRequest<{ count: number }>(`/project/${projectId}/notice/${id}/remind`, { method: 'POST' })
}
