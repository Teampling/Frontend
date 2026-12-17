import assert from 'node:assert/strict'
import test from 'node:test'
import { describeNotification, notificationCategory, visibleNotifications } from '../src/notifications/presentation.ts'

const item = { notification_id: 'event', title: '포스터', detail: '확인해 주세요.', project_id: 'p', target_id: 'w', is_read: false }

test('re-notification invites acknowledgement, not editing', () => {
  const notice = describeNotification({ ...item, event_type: 'notice_reminder', target_type: 2 })
  assert.equal(notice.label, '아직 확인하지 않은 공지예요')
  assert.equal(notice.target, '#project/p/notices/w')
})

test('review decisions and comments say what happened and open the work', () => {
  for (const [type, label] of [['work_comment', '새 댓글이 달렸어요'], ['review_approved', '검토에서 승인됐어요'], ['review_changes', '수정을 요청했어요']]) {
    const info = describeNotification({ ...item, event_type: type, target_type: 1 })
    assert.equal(info.label, label)
    assert.equal(info.target, '#project/p/work/w')
    assert.equal(info.subject, item.title)
  }
})

test('help and contribution events link directly to the correct pane; unavailable projects do not deep-link', () => {
  const teams = [{ id: 'p', name: '전시' }]
  const help = { ...item, event_type: 'help_requested', target_type: 4 }
  assert.equal(describeNotification(help, teams).target, '#project/p/coordination/inbox/w')
  assert.equal(describeNotification({ ...help, event_type: 'contribution_requested' }, teams).target, '#project/p/coordination/portfolio/w')
  assert.equal(describeNotification(help, []).target, undefined)
})

test('duplicate title/detail lines collapse and unknown events still say what they are about', () => {
  const dup = describeNotification({ ...item, event_type: 'notice_created', target_type: 2, title: '새 공지가 등록됐어요', detail: '새 공지가 등록됐어요' })
  assert.equal(dup.label, '새 공지가 등록됐어요')
  assert.equal(dup.subject, '')
  assert.equal(dup.detail, undefined)
  const unknown = describeNotification({ ...item, event_type: 'future_event', target_type: 1, detail: '자세한 내용이에요.' })
  assert.equal(unknown.label, '포스터')
  assert.equal(unknown.subject, '')
  assert.equal(unknown.detail, '자세한 내용이에요.')
  assert.equal(describeNotification({ ...item, event_type: 'future_event', title: ' ', detail: null }).label, '새 소식이 있어요')
})

test('server detail is polished to 해요체 and revision terms', () => {
  const info = describeNotification({ ...item, event_type: 'revision_requested', target_type: 1, detail: '필수 수정 지적을 확인하세요.' })
  assert.equal(info.label, '수정 요청을 보냈어요')
  assert.equal(info.detail, '필수 수정 요청을 확인해 주세요.')
})

test('notification categories group events for the display filter', () => {
  assert.equal(notificationCategory('notice_created'), 'notice')
  assert.equal(notificationCategory('revision_responded'), 'review')
  assert.equal(notificationCategory('review_changes'), 'review')
  assert.equal(notificationCategory('help_requested'), 'coordination')
  assert.equal(notificationCategory('submission_due'), 'submission')
  assert.equal(notificationCategory('project_invited'), 'project')
  assert.equal(notificationCategory('dependency_ready'), 'work')
  assert.equal(notificationCategory('something_new'), 'other')
  const rows = [{ event_type: 'notice_created' }, { event_type: 'work_assigned' }]
  assert.deepEqual(visibleNotifications(rows, ['notice']), [rows[1]])
  assert.deepEqual(visibleNotifications(rows, []), rows)
})
