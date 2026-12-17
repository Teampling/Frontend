import type { Project } from '../data'
import { deadlineInfo } from '../shared/deadlines'
import { teamDay } from '../tasks/taskDates'

export function projectNextDeadline(project: Pick<Project, 'due' | 'next_due'>) {
  const taskDue = project.next_due ? teamDay(project.next_due) : ''
  if (taskDue && (!project.due || taskDue < project.due)) return { date: taskDue, kind: 'task' as const }
  return project.due ? { date: project.due, kind: 'project' as const } : null
}

export function projectDeadlineLabel(project: Pick<Project, 'due' | 'next_due'>) {
  const next = projectNextDeadline(project)
  if (!next) return '마감 없음'
  const info = deadlineInfo(next.date, new Date(teamDay() + 'T12:00:00'))
  const subject = next.kind === 'task' ? '할 일 마감' : '프로젝트 종료'
  return info ? `${subject} ${info.fullLabel}` : `${subject} ${next.date}`
}
