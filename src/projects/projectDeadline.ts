import type { Project } from '../data'
import { teamDay } from '../tasks/taskDates'

export function projectDeadlineLabel(project: Pick<Project, 'due' | 'next_due'>) {
  const taskDue = project.next_due ? teamDay(project.next_due) : ''
  const due = taskDue && (!project.due || taskDue < project.due) ? taskDue : project.due
  return '다음 마감 ' + (due || '없음')
}
