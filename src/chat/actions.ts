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

// Split a search hit around the query so the matched words can be marked.
// Matching is a plain case-insensitive substring, like the server search.
export function highlightParts(content: string, query: string) {
  const needle = query.trim().toLocaleLowerCase()
  if (!needle) return [{ text: content, match: false }]
  const haystack = content.toLocaleLowerCase()
  const parts: { text: string; match: boolean }[] = []
  let from = 0
  for (let at = haystack.indexOf(needle, from); at >= 0; at = haystack.indexOf(needle, from)) {
    if (at > from) parts.push({ text: content.slice(from, at), match: false })
    parts.push({ text: content.slice(at, at + needle.length), match: true })
    from = at + needle.length
  }
  if (from < content.length) parts.push({ text: content.slice(from), match: false })
  return parts.length ? parts : [{ text: content, match: false }]
}

// Search pages run newest first and the API returns no total, so the label
// states the range and whether older results may still follow.
export function historyRangeLabel(offset: number, count: number) {
  if (!count) return offset ? '더 오래된 검색 결과가 없어요.' : '일치하는 메시지가 없어요.'
  const range = `최근 결과부터 ${offset + 1}–${offset + count}번째`
  if (count === searchSize) return `${range} · 더 오래된 결과가 있을 수 있어요.`
  return offset ? `검색 결과 ${offset + count}개 중 ${range} · 마지막 결과예요.` : `검색 결과 ${count}개`
}
