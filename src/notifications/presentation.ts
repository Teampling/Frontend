import type { InvitationStatus, Notification } from '../api/messaging'

const eventLabels = new Map([
  ['notice_created', '새 공지가 등록됐어요'],
  ['notice_updated', '공지가 수정됐어요'],
  ['notice_reminder', '아직 확인하지 않은 공지예요'],
  ['work_updated', '할 일 정보가 바뀌었어요'],
  ['work_unassigned', '할 일 배정이 해제됐어요'],
  ['work_deleted', '할 일이 삭제됐어요'],
  ['work_comment', '새 댓글이 달렸어요'],
  ['work_result', '새 결과물이 올라왔어요'],
  ['work_attachment', '새 파일이 올라왔어요'],
  ['review_requested', '검토를 요청했어요'],
  ['review_approved', '검토에서 승인됐어요'],
  ['review_changes', '수정을 요청했어요'],
  ['review_invalidated', '파일이 바뀌어 다시 검토해야 해요'],
  ['revision_requested', '수정 요청을 보냈어요'],
  ['revision_responded', '고친 내용을 올렸어요'],
  ['revision_resolved', '수정 요청이 해결됐어요'],
  ['dependency_added', '먼저 끝낼 일이 연결됐어요'],
  ['dependency_removed', '먼저 끝낼 일의 연결이 해제됐어요'],
  ['dependency_ready', '기다리던 일이 끝났어요'],
  ['help_requested', '팀원이 도움을 요청했어요'],
  ['transfer_requested', '담당 변경을 요청했어요'],
  ['coordination_accepted', '팀원이 요청을 수락했어요'],
  ['coordination_declined', '팀원이 요청을 거절했어요'],
  ['coordination_cancelled', '팀원이 요청을 취소했어요'],
  ['contribution_requested', '활동 기록 확인을 부탁했어요'],
  ['contribution_confirmed', '활동 기록을 확인했어요'],
  ['contribution_correction', '활동 기록을 고쳐 달라고 했어요'],
  ['submission_updated', '제출 조건이 바뀌었어요'],
  ['submission_confirmed', '제출 조건을 확인했어요'],
  ['submission_reported', '팀원이 학교 제출을 기록했어요'],
  ['submission_invalidated', '제출 파일을 다시 검토해야 해요'],
  ['work_due', '할 일 마감이 다가와요'],
  ['work_overdue', '할 일 마감이 지났어요'],
  ['submission_due', '과제 제출 마감이 다가와요'],
  ['submission_overdue', '과제 제출 마감이 지났어요'],
  ['project_updated', '프로젝트 정보가 바뀌었어요'],
  ['project_member_left', '팀원이 프로젝트를 나갔어요'],
  ['invitation_cancelled', '초대가 취소됐어요'],
  ['notice_deleted', '공지가 삭제됐어요'],
  ['project_due', '프로젝트 종료일이 다가와요'],
  ['work_assigned', '할 일이 배정됐어요'],
  ['work_status_changed', '할 일 상태가 변경됐어요'],
  ['project_invited', '프로젝트에 초대받았어요'],
  ['project_member_joined', '팀원이 초대를 수락했어요'],
  ['project_invitation_declined', '초대받은 사람이 초대를 거절했어요'],
  ['project_member_removed', '프로젝트에서 제외됐어요'],
  ['project_leadership_transferred', '프로젝트 팀장 권한을 받았어요'],
])

const inviteOutcomes: Record<Exclude<InvitationStatus, 'pending'>, string> = {
  accepted: '초대를 수락했어요.',
  declined: '초대를 거절했어요.',
  expired: '초대가 만료됐어요.',
  cancelled: '초대가 취소됐어요.',
  unavailable: '현재 검토할 수 없는 초대예요.',
}

// Server-written detail lines follow the same terms and 해요체 as the rest
// of the app. (Kept local so this module stays free of runtime imports.)
function polishDetail(detail: string | null | undefined) {
  const text = detail?.trim()
  if (!text) return undefined
  return text
    .replace(/수정 지적/g, '수정 요청')
    .replace(/선행 작업/g, '먼저 끝낼 일')
    .replace(/않습니다/g, '않아요')
    .replace(/없습니다/g, '없어요')
    .replace(/있습니다/g, '있어요')
    .replace(/됩니다/g, '돼요')
    .replace(/합니다/g, '해요')
    .replace(/하세요/g, '해 주세요')
}

export function describeNotification(item: Notification, projects: { id: string; name: string }[] = []) {
  const title = item.title?.trim() ?? ''
  const explicitLabel = item.event_type === 'work_status_changed' ? title : ''
  const knownLabel = eventLabels.get(item.event_type)
  // An event this build does not know yet still says what it is about when
  // the server sent a title, instead of a bare "새 알림".
  const label = explicitLabel || knownLabel || title || '새 소식이 있어요'
  const source = projects.find(project => project.id === item.project_id)?.name
  const subject = explicitLabel || !knownLabel || title === label || title === source ? '' : title
  const invite = item.event_type === 'project_invited'
  const outcome = item.invitation_status && item.invitation_status !== 'pending' ? inviteOutcomes[item.invitation_status] : undefined
  const token = !outcome && item.invitation_token
  const rawDetail = invite ? outcome ?? (token ? '초대 내용을 검토해 주세요.' : '현재 검토할 수 없는 초대예요.')
    : polishDetail(item.detail)
  const detail = rawDetail && rawDetail !== label && rawDetail !== subject ? rawDetail : undefined
  let target = invite && token ? '#invite/' + encodeURIComponent(token) : undefined
  if (item.project_id && item.event_type !== 'project_invited' && item.event_type !== 'project_member_removed') {
    const root = '#project/' + item.project_id
    if (item.target_type === 1 && item.target_id) target = root + '/work/' + item.target_id
    if (item.target_type === 2 && item.target_id) target = root + '/notices/' + item.target_id
    if (item.target_type === 0) target = root
    if (item.event_type.startsWith('submission_')) target = root + '/submission'
    const section = item.event_type.startsWith('contribution_') ? 'portfolio'
      : /^(help_requested|transfer_requested|coordination_)/.test(item.event_type) ? 'inbox' : undefined
    if (section) {
      const suffix = item.target_id ? '/' + encodeURIComponent(item.target_id) : ''
      // For requests the notification carries a request ID, not the work ID.
      target = !source ? undefined : section === 'portfolio'
        ? `#account/portfolio/${encodeURIComponent(item.project_id)}${suffix}` : `${root}/requests${suffix}`
    }
    if (item.event_type === 'work_deleted') target = root + '/work'
    if (item.event_type === 'notice_deleted') target = root + '/notices'
  }
  return { label, subject, detail, target, source }
}
export function removedProjectId(event: unknown) {
  if (!event || typeof event !== 'object' || !('event_type' in event) || event.event_type !== 'project_member_removed') return
  if ('project_id' in event && typeof event.project_id === 'string' && event.project_id) return event.project_id
}

export function mergeNotificationPage(current: Notification[], incoming: Notification[]) {
  return [...new Map([...current, ...incoming].map(item => [item.notification_id, item])).values()]
}

export function groupAlerts(items: Notification[]) {
  const groups: Notification[][] = []
  for (const item of items) {
    const group = groups.at(-1)
    if (item.target_type === 1 && item.target_id && item.project_id && group?.[0].target_type === 1 &&
      item.project_id === group[0].project_id && item.target_id === group[0].target_id) group.push(item)
    else groups.push([item])
  }
  return groups
}

export function openAlert(href: string, navigate: (href: string) => void, mark: () => Promise<void>) {
  navigate(href)
  return mark()
}

export async function trackRead(id: string, pending: Set<string>, write: () => Promise<unknown>,
  settled: (id: string, failed: boolean) => void) {
  if (pending.has(id)) return
  pending.add(id)
  let failed = false
  try { await write() }
  catch { failed = true }
  finally {
    pending.delete(id)
    settled(id, failed)
  }
}
// Display-filter categories for the notification settings. Hiding a category
// only filters this list on this device; the unread badge and the server's
// records are untouched, and the panel says so.
export const notificationCategories = [
  { id: 'notice', label: '공지' },
  { id: 'work', label: '할 일' },
  { id: 'review', label: '검토·수정 요청' },
  { id: 'coordination', label: '도움·담당 변경' },
  { id: 'submission', label: '제출' },
  { id: 'project', label: '프로젝트·초대' },
  { id: 'other', label: '기타' },
] as const

export type NotificationCategory = typeof notificationCategories[number]['id']

export function notificationCategory(eventType: string): NotificationCategory {
  if (eventType.startsWith('notice_')) return 'notice'
  if (eventType.startsWith('review_') || eventType.startsWith('revision_')) return 'review'
  if (/^(help_|transfer_|coordination_|contribution_)/.test(eventType)) return 'coordination'
  if (eventType.startsWith('submission_')) return 'submission'
  if (eventType.startsWith('project_') || eventType.startsWith('invitation_')) return 'project'
  if (eventType.startsWith('work_') || eventType.startsWith('dependency_')) return 'work'
  return 'other'
}

export function visibleNotifications<T extends { event_type: string }>(items: T[], hidden: string[]) {
  if (!hidden.length) return items
  const muted = new Set(hidden)
  return items.filter(item => !muted.has(notificationCategory(item.event_type)))
}