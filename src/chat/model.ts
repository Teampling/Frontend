import { currentMemberId } from '../data'
import type { Project, Room } from '../data'
import { projectMembers } from '../shared/project'

export function roomPeer(project: Project, room: Room) {
  if (room.type !== 'direct') return undefined
  return projectMembers(project).find(member => member.id !== currentMemberId && room.member_ids?.includes(member.id))
}

export function roomTitle(project: Project, room: Room) {
  return room.type === 'direct' ? roomPeer(project, room)?.username ?? '알 수 없는 팀원' : room.name || '프로젝트 단체 채팅'
}

export function chatTime(value?: string) {
  if (!value) return ''
  const date = new Date(value)
  if (!Number.isFinite(date.getTime())) return ''
  return date.toDateString() === new Date().toDateString()
    ? date.toLocaleTimeString('ko-KR', { hour: 'numeric', minute: '2-digit' })
    : date.toLocaleDateString('ko-KR', { month: 'numeric', day: 'numeric' })
}

export function unreadMessages(room: Room) {
  const readIndex = room.messages.findIndex(message => message.id === room.last_read_message_id)
  return room.messages.length - readIndex - 1
}

export function activeRooms(project: Project) {
  return project.rooms.filter(room => room.type === 'group' || room.type === 'direct')
}

export function lastMessageTime(room: Room) {
  return room.messages.at(-1)?.created_at ?? ''
}
