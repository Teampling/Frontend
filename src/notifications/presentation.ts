import type { Notification } from '../api/messaging'

const eventLabels = new Map([
  ['notice_created', '새 공지가 등록됐어요'],
  ['notice_updated', '공지가 수정됐어요'],
  ['work_assigned', '업무가 배정됐어요'],
  ['work_status_changed', '업무 상태가 변경됐어요'],
  ['project_invited', '프로젝트에 초대받았어요'],
  ['project_member_joined', '팀원이 초대를 수락했어요'],
  ['project_invitation_declined', '초대받은 사람이 초대를 거절했어요'],
  ['project_member_removed', '프로젝트에서 제외됐어요'],
  ['project_leadership_transferred', '프로젝트 팀장 권한을 받았어요'],
])

export function describeNotification(item: Notification) {
  const label = eventLabels.get(item.event_type) ?? '새 알림'
  const subject = item.title.trim()
  const detail = item.event_type === 'project_invited'
    ? '초대 메일에서 수락하거나 거절할 수 있어요.'
    : item.detail?.trim()
  let target: string | undefined
  if (item.project_id && item.event_type !== 'project_invited' && item.event_type !== 'project_member_removed') {
    const root = '#project/' + item.project_id
    if (item.target_type === 1 && item.target_id) target = root + '/work/' + item.target_id
    if (item.target_type === 2 && item.target_id) target = root + '/notices/' + item.target_id
    if (item.target_type === 0) target = root
  }
  return { label, subject, detail, target }
}
