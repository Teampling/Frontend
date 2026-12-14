import assert from 'node:assert/strict'
import test from 'node:test'
import { describeNotification, mergeNotificationPage } from '../src/notifications/presentation.ts'

test('work status alerts prefer their explicit title and fall back for legacy empty titles', () => {
  const item = { event_type: 'work_status_changed', target_type: 1, target_id: 'w', project_id: 'p' }
  assert.equal(describeNotification({ ...item, title: ' 검토 요청 · PDF ' }).label, '검토 요청 · PDF')
  assert.equal(describeNotification({ ...item, title: '검토 요청 · PDF' }).subject, '')
  assert.equal(describeNotification({ ...item, title: ' ' }).label, '할 일 상태가 변경됐어요')
})

test('overlapping pages update shared rows in place without duplicating or reordering them', () => {
  const first = { notification_id: 'a', is_read: false }
  const overlap = { ...first, is_read: true }
  const last = { notification_id: 'b', is_read: false }
  assert.deepEqual(mergeNotificationPage([first], [overlap, last]), [overlap, last])
})
