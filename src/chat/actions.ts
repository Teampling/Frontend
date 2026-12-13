import type { ChatMessage, ChatRoom } from '../api/messaging'
import type { Project } from '../data'

export function messageTask(project: Project, room: ChatRoom, message: ChatMessage) {
  if (room.type !== 'group' || room.project_id !== project.id || message.chat_room_id !== room.id) return null
  // Older room responses lack project_wide. Fail closed without the project roster.
  if (room.project_wide === false) return null
  if (room.project_wide === undefined) {
    const readers = new Set(room.members.map(m => m.id))
    if (!project.member_records?.length || (project.leader_id && !readers.has(project.leader_id)) ||
      project.member_records.some(member => !readers.has(member.id))) return null
  }
  const task = project.tasks.find(item => item.source_message_id === message.id)
  if (task) return { href: `#project/${project.id}/work/${task.id}` }
  const title = Array.from(message.content.trim().split(/\r?\n/, 1)[0]).slice(0, 100).join('')
  return { initial: { title, detail: message.content, source_message_id: message.id } }
}

export function sendOnEnter(event: Pick<KeyboardEvent, 'key' | 'repeat' | 'isComposing' | 'keyCode' | 'shiftKey'>) {
  return event.key === 'Enter' && !event.repeat && !event.isComposing && event.keyCode !== 229 && !event.shiftKey
}

export function chatOrigin(project: Project, returnTo?: string) {
  return returnTo === '#chat' ? '#chat' : `#project/${project.id}/rooms`
}

export type HistoryQuery = { around: string } | { q: string; offset: number }
export const searchSize = 20
export function historyPath(roomId: string, query: HistoryQuery) {
  const params = 'around' in query
    ? new URLSearchParams({ limit: '21', around_id: query.around })
    : new URLSearchParams({ limit: String(searchSize), offset: String(query.offset), q: query.q })
  return `/chat/rooms/${roomId}/messages?${params}`
}
