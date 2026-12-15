import assert from 'node:assert/strict'
import test from 'node:test'
import { describeNotification } from '../src/notifications/presentation.ts'

const item = { notification_id: 'event', title: '포스터', detail: '확인해 주세요.', project_id: 'p', target_id: 'w', is_read: false }

test('re-notification invites acknowledgement, not editing', () => {
  const notice = describeNotification({ ...item, event_type: 'notice_reminder', target_type: 2 })
  assert.equal(notice.label, '아직 확인하지 않은 공지예요')
  assert.equal(notice.target, '#project/p/notices/w')
})

test('review decisions and comments say what happened and open the work', () => {
  for (const [type, label] of [['work_comment', '새 댓글이 달렸어요'], ['review_approved', '파일이 승인됐어요'], ['review_changes', '수정을 요청했어요']]) {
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
