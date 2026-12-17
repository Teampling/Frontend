import type { Notice, Project } from '../data'
import { apiList, apiRequest, jsonRequest } from './client'
import type { Account } from './members'
import { teamDay } from '../tasks/taskDates'

type ProjectDto = {
  next_due?: string | null
  favorite?: boolean; banner?: string | null; cover_id?: string | null
  id: string; leader_id: string; name: string; start_date: string; end_date: string; detail?: string | null
}
export type ProjectInput = { banner?: string | null; name: string; detail?: string; start_date?: string; end_date?: string }

const pathFor = (id: string) => '/project/' + encodeURIComponent(id)
export const coverPath = (id: string) => pathFor(id) + '/cover'

export async function saveCover(id: string, file: File | null) {
  if (file === null) return apiRequest(coverPath(id), { method: 'DELETE' })
  const body = new FormData()
  body.set('file', file)
  return apiRequest(coverPath(id), { method: 'PUT', body })
}

function toProject(dto: ProjectDto): Project {
  return {
    ...dto, start_date: teamDay(dto.start_date), end_date: teamDay(dto.end_date),
    due: teamDay(dto.end_date), description: dto.detail ?? '', detail: dto.detail ?? '',
    favorite: !!dto.favorite, members: [], tasks: [], notices: [], rooms: [], invitations: [],
  }
}

export async function runProjectQuery(): Promise<Project[]> {
  return (await apiList<ProjectDto>('/project/me')).map(toProject)
}

export async function listProjectMembers(id: string) {
  const members = await apiRequest<{ member: Account }[]>(pathFor(id) + '/members')
  return members.map(({ member }) => ({
    id: member.id, username: member.username || member.email, email: member.email, profile_url: member.profile_url ?? undefined,
  }))
}

export async function newestNotices(id: string) {
  const response = await apiRequest<{ items: Notice[] }>(pathFor(id) + '/notice?page=1&size=4')
  return response.items
}

export const createProject = (data: ProjectInput) => apiRequest<ProjectDto>('/project', jsonRequest('POST', data))
export const deleteProject = (id: string) => apiRequest(pathFor(id), { method: 'DELETE' })
export const editProject = (id: string, data: ProjectInput) => apiRequest<ProjectDto>(pathFor(id), jsonRequest('PATCH', data))
export const inviteMember = (id: string, memberId: string) => apiRequest(pathFor(id) + '/invite', jsonRequest('POST', { member_id: memberId }))
export const answerInvitation = (token: string, answer: 'accept' | 'decline') =>
  apiRequest('/project/invite/' + answer, jsonRequest('POST', { token }))
export const transferLeadership = (id: string, memberId: string) => apiRequest(pathFor(id) + '/leader', jsonRequest('PATCH', { member_id: memberId }))
export const removeMember = (id: string, memberId: string) => apiRequest(pathFor(id) + '/members/' + encodeURIComponent(memberId), { method: 'DELETE' })
export const leaveProject = (id: string) => apiRequest(pathFor(id) + '/leave', { method: 'DELETE' })
