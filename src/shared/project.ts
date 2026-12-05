import type { Project } from '../data'

export type UpdateProject = (projectId: string, change: (value: Project) => Project) => boolean

export function projectMembers(project: Project) {
  return project.member_records ?? []
}
