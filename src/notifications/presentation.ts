import type { InvitationStatus, Notification } from '../api/messaging'

const eventLabels = new Map([
  ['notice_created', '새 공지가 등록됐어요'],
  ['notice_updated', '공지가 수정됐어요'],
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

export function describeNotification(item: Notification, projects: { id: string; name: string }[] = []) {
  const title = item.title?.trim() ?? ''
  const explicitLabel = item.event_type === 'work_status_changed' ? title : ''
  const label = explicitLabel || (eventLabels.get(item.event_type) ?? '새 알림')
  const subject = explicitLabel ? '' : title
  const source = projects.find(project => project.id === item.project_id)?.name
  const invite = item.event_type === 'project_invited'
  const outcome = item.invitation_status && item.invitation_status !== 'pending' ? inviteOutcomes[item.invitation_status] : undefined
  const token = !outcome && item.invitation_token
  const detail = invite ? outcome ?? (token ? '초대 검토하기' : '현재 검토할 수 없는 초대예요.') : item.detail?.trim()
  let target = invite && token ? '#invite/' + encodeURIComponent(token) : undefined
  if (item.project_id && item.event_type !== 'project_invited' && item.event_type !== 'project_member_removed') {
    const root = '#project/' + item.project_id
    if (item.target_type === 1 && item.target_id) target = root + '/work/' + item.target_id
    if (item.target_type === 2 && item.target_id) target = root + '/notices/' + item.target_id
    if (item.target_type === 0) target = root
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
