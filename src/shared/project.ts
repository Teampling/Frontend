import type { Project } from '../data'

export type UpdateProject = (projectId: string, change: (value: Project) => Project) => boolean

export function projectMembers(project: Project) {
  return project.member_records ?? []
}

export function isKnownProjectMember(project: Pick<Project, 'leader_id' | 'member_records'>, id: string) {
  return id === project.leader_id || Boolean(project.member_records?.some(person => person.id === id))
}
