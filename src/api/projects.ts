import type { Notice, Project, Task } from '../data'
import { apiList, apiRequest, jsonRequest } from './client'
import type { Account } from './members'
import { listProjectNotices } from './notices'
import { listMyWork, listProjectWork } from './work'

type ProjectDto = {
  id: string; leader_id: string; name: string; start_date: string; end_date: string; detail?: string | null
}
export type ProjectInput = { name: string; detail?: string; start_date?: string; end_date?: string }

const pathFor = (id: string) => '/project/' + encodeURIComponent(id)

function toProject(dto: ProjectDto): Project {
  return {
    ...dto, start_date: dto.start_date.slice(0, 10), end_date: dto.end_date.slice(0, 10),
    due: dto.end_date.slice(0, 10), description: dto.detail ?? '', detail: dto.detail ?? '',
    favorite: false, members: [], tasks: [], notices: [], rooms: [], invitations: [],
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

export async function getProjectDetails(id: string) {
  const [member_records, tasks, notices] = await Promise.all([
    listProjectMembers(id), listProjectWork(id), listProjectNotices(id),
  ])
  return { member_records, members: member_records.map(member => member.username), tasks, notices }
}

export async function loadHomeNotices(projectIds: string[]) {
  const notices: { projectId: string; notice: Notice }[] = []
  for (const id of projectIds) {
    const { items } = await apiRequest<{ items: Notice[] }>(pathFor(id) + '/notice?page=1&size=' + (4 - notices.length))
    notices.push(...items.slice(0, 4 - notices.length).map(notice => ({ projectId: id, notice })))
    if (notices.length === 4) break
  }
  return notices
}

export async function loadWorkspaceMembers(projectIds: string[]) {
  const records = new Map<string, Awaited<ReturnType<typeof listProjectMembers>>>()
  let failed = false
  for (let index = 0; index < projectIds.length; index += 4) {
    const batch = projectIds.slice(index, index + 4)
    const results = await Promise.allSettled(batch.map(listProjectMembers))
    results.forEach((result, offset) => {
      if (result.status === 'fulfilled') records.set(batch[offset], result.value)
      else failed = true
    })
  }
  return { records, failed }
}

export async function loadWorkspaceWork(projectIds: string[]) {
  async function listWorks() {
    const entries: [string, Task[]][] = []
    for (let index = 0; index < projectIds.length; index += 4) {
      const batch = projectIds.slice(index, index + 4)
      entries.push(...await Promise.all(batch.map(async (id): Promise<[string, Task[]]> => [id, await listProjectWork(id)])))
    }
    return new Map(entries)
  }
  const [assignedSources, authored] = await Promise.all([listWorks(), listMyWork()])
  return { assignedSources, authored }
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
