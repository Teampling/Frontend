import type { Project } from '../data'
import { apiList, apiRequest, jsonRequest } from './client'
import type { Account } from './members'
import { listProjectNotices } from './notices'
import { listProjectWork } from './work'

type ProjectDto = {
  id: string; leader_id: string; name: string; start_date: string; end_date: string; detail?: string | null
}
export type ProjectInput = { name: string; detail?: string; start_date?: string; end_date?: string }

const pathFor = (id: string) => '/project/' + encodeURIComponent(id)

async function hydrateProject(dto: ProjectDto): Promise<Project> {
  const [members, tasks, notices] = await Promise.all([
    apiRequest<{ member: Account }[]>(pathFor(dto.id) + '/members'),
    listProjectWork(dto.id),
    listProjectNotices(dto.id),
  ])
  const memberRecords = members.map(({ member }) => ({
    id: member.id, username: member.username || member.email, email: member.email, profile_url: member.profile_url ?? undefined,
  }))
  return {
    ...dto, start_date: dto.start_date.slice(0, 10), end_date: dto.end_date.slice(0, 10),
    due: dto.end_date.slice(0, 10), description: dto.detail ?? '', detail: dto.detail ?? '',
    favorite: false, member_records: memberRecords, members: memberRecords.map(member => member.username),
    tasks, notices, rooms: [], invitations: [],
  }
}

export async function runProjectQuery(): Promise<Project[]> {
  const items = await apiList<ProjectDto>('/project/me')
  const results: Project[] = []
  // Each project requires three independently scoped requests.
  for (let index = 0; index < items.length; index += 4) {
    results.push(...await Promise.all(items.slice(index, index + 4).map(hydrateProject)))
  }
  return results
}

export async function getProject(id: string) {
  return hydrateProject(await apiRequest<ProjectDto>(pathFor(id)))
}

export const createProject = (data: ProjectInput) => apiRequest<ProjectDto>('/project', jsonRequest('POST', data))
export const deleteProject = (id: string) => apiRequest(pathFor(id), { method: 'DELETE' })
export const editProject = (id: string, data: ProjectInput) => apiRequest<ProjectDto>(pathFor(id), jsonRequest('PATCH', data))
export const inviteMember = (id: string, memberId: string) => apiRequest(pathFor(id) + '/invite', jsonRequest('POST', { member_id: memberId }))
export const answerInvitation = (token: string, answer: 'accept' | 'decline') =>
  apiRequest('/project/invite/' + answer + '?' + new URLSearchParams({ token }), { method: 'POST' })
export const transferLeadership = (id: string, memberId: string) => apiRequest(pathFor(id) + '/leader', jsonRequest('PATCH', { member_id: memberId }))
export const removeMember = (id: string, memberId: string) => apiRequest(pathFor(id) + '/members/' + encodeURIComponent(memberId), { method: 'DELETE' })
export const leaveProject = (id: string) => apiRequest(pathFor(id) + '/leave', { method: 'DELETE' })
