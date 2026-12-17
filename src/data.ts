export const statuses = ['할 일', '진행 중', '완료'] as const
export type Status = (typeof statuses)[number]
export const workStates = { '할 일': 'planned', '진행 중': 'doing', '완료': 'done' } as const
export const currentMemberId = '00000000-0000-4000-8000-000000000001'
export function localId() {
  if (globalThis.crypto?.randomUUID) return globalThis.crypto.randomUUID()
  const bytes = globalThis.crypto.getRandomValues(new Uint8Array(16))
  bytes[6] = (bytes[6] & 15) | 64
  bytes[8] = (bytes[8] & 63) | 128
  const hex = Array.from(bytes, byte => byte.toString(16).padStart(2, '0')).join('')
  return [hex.slice(0, 8), hex.slice(8, 12), hex.slice(12, 16), hex.slice(16, 20), hex.slice(20)].join('-')
}
export type Member = { id: string; username: string; email?: string; profile_url?: string }
export type Task = {
  work_number?: number
  updated_at?: string | null
  review_status?: 'none' | 'requested' | 'changes' | 'approved'
  reviewer_id?: string | null; comment_count?: number; attachment_count?: number; preview_id?: string | null
  checklist_done?: number; checklist_total?: number; all_day?: boolean; source_message_id?: string | null
  id: string; title: string; assignee?: string; assignee_ids?: string[]; author_id?: string; detail?: string; start_date?: string; end_date?: string; due: string; status: Status; state?: (typeof workStates)[Status] }
export type Notice = { id: string; content_revision?: number; title: string; body?: string; detail?: string; pinned?: boolean; updated_at?: string; requires_ack?: boolean; acknowledged?: boolean; created_at?: string }
export type Message = { id: string; author?: string; body?: string; sender_id?: string; content?: string; created_at?: string }
export type Room = { id: string; name: string | null; messages: Message[]; type?: 'group' | 'direct' | 'legacy'; member_ids?: string[]; last_read_message_id?: string }
export type Project = {
  next_due?: string | null
  banner?: string | null
  cover_id?: string | null
  id: string; name: string; description: string; due: string; favorite: boolean
  start_date?: string; end_date?: string; detail?: string; leader_id?: string; members: string[]; member_records?: Member[]; invitations: string[]; invitation_records?: Invitation[]; tasks: Task[]; notices: Notice[]; rooms: Room[]
}
export type Invitation = { id: string; project_id: string; member_id: string; status: 'pending' | 'accepted' | 'declined'; expires_at: string }
