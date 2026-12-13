import { apiRequest, jsonRequest } from './client'

export type InvitationPreview = {
  project_id: string; project_name: string; inviter_name: string | null; is_member: boolean; expires_at: string
}
export type TeamInvitation = {
  id: string; project_id: string; member_id: string; email: string; username: string | null
  status: 'pending' | 'declined' | 'accepted' | 'expired' | 'cancelled'
  sent_at: string; expires_at: string; resend_at: string
}
const projectPath = (id: string) => '/project/' + encodeURIComponent(id)
const invitationPath = (projectId: string, id: string) => projectPath(projectId) + '/invitations/' + encodeURIComponent(id)

export function setFavorite(projectId: string, favorite: boolean): Promise<unknown> {
  return apiRequest(projectPath(projectId) + '/favorite', jsonRequest('PUT', { favorite }))
}
export function previewInvitation(token: string, signal: AbortSignal) {
  return apiRequest<InvitationPreview>('/project/invite/preview', { ...jsonRequest('POST', { token }), signal, cache: 'no-store' })
}
export function listInvitations(projectId: string, signal: AbortSignal) {
  return apiRequest<TeamInvitation[]>(projectPath(projectId) + '/invitations', { signal, cache: 'no-store' })
}
export function resendInvitation(projectId: string, id: string) {
  return apiRequest(invitationPath(projectId, id) + '/resend', { method: 'POST' })
}
export function cancelInvitation(projectId: string, id: string) {
  return apiRequest(invitationPath(projectId, id), { method: 'DELETE' })
}
