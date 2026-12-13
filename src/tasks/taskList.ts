import type { Task } from '../data'

export type TaskRelation = 'all' | 'assigned' | 'authored' | 'delegated' | 'unassigned'

export function matchesTaskRelation(task: Pick<Task, 'assignee_ids' | 'author_id'>, relation: TaskRelation, memberId?: string) {
  if (relation === 'all') return true
  if (!memberId) return false
  const assigned = Boolean(task.assignee_ids?.includes(memberId))
  if (relation === 'assigned') return assigned
  if (task.author_id !== memberId) return false
  if (relation === 'authored') return true
  if (relation === 'unassigned') return !task.assignee_ids?.length
  return !assigned && Boolean(task.assignee_ids?.length)
}

export function orderMyTasks<T extends { task: Pick<Task, 'due' | 'status'> }>(entries: readonly T[]) {
  return [...entries].sort(({ task: a }, { task: b }) => {
    const aDone = a.status === '완료'
    const bDone = b.status === '완료'
    if (aDone !== bDone) return aDone ? 1 : -1
    if (aDone || a.due === b.due) return 0
    if (!a.due) return 1
    if (!b.due) return -1
    return a.due < b.due ? -1 : 1
  })
}