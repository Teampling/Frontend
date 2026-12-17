import type { Task } from '../data'

type Participants = Pick<Task, 'assignee_ids' | 'author_id' | 'reviewer_id' | 'review_status'>
export type TaskRelation = 'all' | 'assigned' | 'authored' | 'delegated' | 'unassigned' | 'review'

export function assignment(task: Participants, memberId: string) {
  if (task.assignee_ids?.includes(memberId)) return 'mine'
  if (task.author_id !== memberId) return null
  return task.assignee_ids?.length ? 'sent' : 'unassigned'
}

export function needsReview(task: Participants, memberId: string) {
  return task.review_status === 'requested' && task.reviewer_id === memberId
}

export function workIsRelevant(task: Participants, memberId: string) {
  return assignment(task, memberId) !== null || needsReview(task, memberId)
}

export function matchesTaskRelation(task: Participants, relation: TaskRelation, memberId?: string) {
  if (relation === 'all') return true
  if (!memberId) return false
  if (relation === 'authored') return task.author_id === memberId
  if (relation === 'review') return needsReview(task, memberId)
  const role = assignment(task, memberId)
  if (relation === 'assigned') return role === 'mine'
  if (relation === 'delegated') return role === 'sent'
  return role === 'unassigned'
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
export type TaskSort = 'due' | 'due-desc' | 'title' | 'status'

const statusOrder: Record<string, number> = { '할 일': 0, '진행 중': 1, '완료': 2 }

export function sortTasks<T extends { task: Pick<Task, 'due' | 'status' | 'title' | 'review_status'> }>(
  entries: readonly T[], sort: TaskSort = 'due',
) {
  if (sort === 'due') return orderMyTasks(entries)
  return [...entries].sort(({ task: a }, { task: b }) => {
    const aDone = a.status === '완료'
    const bDone = b.status === '완료'
    if (aDone !== bDone) return aDone ? 1 : -1
    if (sort === 'title') return a.title.localeCompare(b.title, 'ko')
    if (sort === 'status') {
      const rank = (task: T['task']) => task.review_status === 'requested' ? 2 : statusOrder[task.status] ?? 0
      return rank(a) - rank(b) || (a.due || '9999').localeCompare(b.due || '9999')
    }
    // due-desc: latest deadline first, undated last within the open group.
    if (!a.due || !b.due) return a.due ? -1 : b.due ? 1 : 0
    return b.due.localeCompare(a.due)
  })
}
