import { historyPath, type HistoryQuery } from '../chat/actions'
import type { TeamInvitation } from './team'
import { apiRequest, jsonRequest } from './client'

export type ChatMember = { id: string; username: string; profile_url: string | null }
export type ChatMessage = { id: string; chat_room_id: string; sender_id: string | null; sender: ChatMember | null; content: string; created_at: string }
export type ChatRoom = { id: string; project_wide?: boolean; project_id: string; type: 'group' | 'direct'; name: string | null; members: ChatMember[]; unread_count: number; last_message: ChatMessage | null }
export type InvitationStatus = TeamInvitation['status'] | 'unavailable'
export type Notification = { notification_id: string; created_at?: string; invitation_token?: string | null; invitation_status?: InvitationStatus | null; event_type: string; title: string; detail: string | null; target_type: number; target_id: string | null; project_id: string | null; is_read: boolean }
type Page<T> = { items: T[]; total: number; size: number }

export const listRooms = (projectId: string, signal?: AbortSignal) =>
  apiRequest<ChatRoom[]>(`/chat/projects/${projectId}/rooms`, { signal })
export const listMessages = (roomId: string, offset: number, signal?: AbortSignal) =>
  apiRequest<ChatMessage[]>(`/chat/rooms/${roomId}/messages?limit=50&offset=${offset}`, { signal })
export const findMessages = (roomId: string, query: HistoryQuery, signal?: AbortSignal) =>
  apiRequest<ChatMessage[]>(historyPath(roomId, query), { signal })
export const openDirectRoom = (projectId: string, memberId: string) =>
  apiRequest<ChatRoom>(`/chat/projects/${projectId}/rooms/direct`, jsonRequest('POST', { target_member_id: memberId }))
export const markRoomRead = (roomId: string, messageId: string) =>
  apiRequest<null>(`/chat/rooms/${roomId}/read/${messageId}`, { method: 'POST' })
export const deleteDirectRoom = (roomId: string) => apiRequest<null>(`/chat/rooms/${roomId}`, { method: 'DELETE' })
export const listNotifications = (page: number, signal?: AbortSignal, unreadOnly = false) =>
  apiRequest<Page<Notification>>(`/notifications?page=${page}&size=30${unreadOnly ? '&unread_only=true' : ''}`, { signal, cache: 'no-store' })
export const countNotifications = (signal?: AbortSignal) =>
  apiRequest<{ count: number }>('/notifications/count/unread', { signal, cache: 'no-store' })
export const readNotifications = (id?: string) =>
  apiRequest<null>(id ? `/notifications/read/one/${id}` : '/notifications/read/all', { method: 'PATCH' })