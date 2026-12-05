import type { Project, Task } from '../data'
import { projectUrl } from '../shared/navigation'
import { projectMembers } from '../shared/project'

export type TaskEntry = { task: Task; project: Project }

export function taskUrl(project: Project, task: Task) {
  return projectUrl(project, 'work/' + task.id)
}

export function taskKey(project: Project, task: Task) {
  return project.id + '/' + task.id
}

export function taskLinkId(project: Project, task: Task) {
  return 'task-link-' + taskKey(project, task)
}

export function assigneeNames(project: Project, task: Task) {
  if (!task.assignee_ids?.length) return task.assignee || '미지정'
  return task.assignee_ids.map(id => projectMembers(project).find(member => member.id === id)?.username ?? '알 수 없는 팀원').join(', ')
}
