import { ApiError } from '../api/client'
import { findMessages, listRooms } from '../api/messaging'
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
export function memberLabel(project: Project, id: string) {
  const members = projectMembers(project)
  const member = members.find(person => person.id === id)
  if (!member) return '알 수 없는 팀원'
  const sameName = members.filter(person => person.username === member.username)
  if (sameName.length < 2) return member.username
  // Distinguish namesakes by order, not by exposing an email or id fragment.
  return `${member.username} (동명이인 ${sameName.findIndex(person => person.id === id) + 1})`
}
export const lanes = ['시작 전', '진행 중', '검토 요청', '완료'] as const
export type Lane = (typeof lanes)[number]
export const reviewWaiting = '검토 대기'

export function laneLabel(lane: Lane) {
  return lane === '검토 요청' ? reviewWaiting : lane
}

export function statusLabel(status: Task['status']) {
  return status === '할 일' ? '시작 전' : status
}

export function laneOf(task: Task): Lane {
  if (task.review_status === 'requested') return '검토 요청'
  return statusLabel(task.status)
}

export function taskStatusLabel(task: Task) {
  return task.status !== '완료' && task.review_status === 'changes' ? '수정 요청' : laneLabel(laneOf(task))
}

export function contributor(task: Pick<Task, 'author_id' | 'assignee_ids'>, memberId?: string) {
  return Boolean(memberId && (task.author_id === memberId || task.assignee_ids?.includes(memberId)))
}

export function canMove(task: Task, memberId?: string, next?: Task['status']) {
  return contributor(task, memberId) &&
    (next !== '완료' || (task.review_status !== 'requested' && task.review_status !== 'changes'))
}


export async function findTaskConversation(project: Project, sourceId: string, signal: AbortSignal) {
  const rooms = await listRooms(project.id, signal)
  for (const room of rooms) {
    if (room.project_id !== project.id || room.type !== 'group' || room.project_wide === false) continue
    if (room.project_wide === undefined && (!project.member_records?.length ||
      projectMembers(project).some(member => !room.members.some(reader => reader.id === member.id)) ||
      (project.leader_id && !room.members.some(reader => reader.id === project.leader_id)))) continue
    try {
      const messages = (await findMessages(room.id, { around: sourceId }, signal))
        .filter(message => message.chat_room_id === room.id)
      if (messages.some(message => message.id === sourceId)) {
        return { roomId: room.id, messages: messages.sort((a, b) => (a.created_at ?? '').localeCompare(b.created_at ?? '')) }
      }
    } catch (error) {
      if (!(error instanceof ApiError && error.status === 404)) throw error
    }
  }
  return null
}
