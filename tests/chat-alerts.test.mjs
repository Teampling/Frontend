import assert from 'node:assert/strict'
import test from 'node:test'
import * as alerts from '../src/notifications/presentation.ts'

const alert = { notification_id: 'a', event_type: 'work_assigned', title: 'PDF', project_id: 'p', target_type: 1, target_id: 'w', is_read: false }

test('labels project sources and only folds consecutive changes to the same work in the same project', () => {
  const rows = [alert, { ...alert, notification_id: 'b', event_type: 'work_status_changed' },
    { ...alert, notification_id: 'c', project_id: 'second' }, { ...alert, notification_id: 'd' }]
  assert.equal(alerts.describeNotification(rows[2], [{ id: 'second', name: 'Studio' }]).source, 'Studio')
  assert.deepEqual(alerts.groupAlerts(rows).map(group => group.map(a => a.notification_id)), [['a', 'b'], ['c'], ['d']])
})

test('an invite target requires an active recipient-specific token', () => {
  const invite = { ...alert, event_type: 'project_invited', target_type: 0 }
  assert.equal(alerts.describeNotification(invite).target, undefined)
  assert.equal(alerts.describeNotification({ ...invite, invitation_token: 'token' }).target, '#invite/token')
})

test('answered invitations show their historical outcome instead of opening a token', () => {
  const invite = { ...alert, event_type: 'project_invited', target_type: 0, invitation_token: 'stale' }
  const accepted = alerts.describeNotification({ ...invite, invitation_status: 'accepted' })
  const declined = alerts.describeNotification({ ...invite, invitation_status: 'declined' })
  assert.equal(accepted.detail, '초대를 수락했어요.')
  assert.equal(declined.detail, '초대를 거절했어요.')
  assert.equal(accepted.target, undefined)
  assert.equal(declined.target, undefined)
  assert.equal(alerts.describeNotification({ ...invite, invitation_status: 'expired' }).detail, '초대가 만료됐어요.')
  assert.equal(alerts.describeNotification({ ...invite, invitation_status: 'cancelled' }).detail, '초대가 취소됐어요.')
})

test('project removal invalidates only the affected project for the recipient', () => {
  assert.equal(alerts.removedProjectId({ event_type: 'project_member_removed', project_id: 'team' }), 'team')
  assert.equal(alerts.removedProjectId({ event_type: 'project_invited', project_id: 'team' }), undefined)
  assert.equal(alerts.removedProjectId({ event_type: 'project_member_removed' }), undefined)
  assert.equal(alerts.removedProjectId(null), undefined)
})

test('navigate immediately, keep a failed read pending for retry, deduplicate rapid opens', async () => {
  const pending = new Set()
  const failures = new Set()
  let writes = 0
  let target
  const write = async () => { if (++writes === 1) throw new Error('503') }
  const read = () => alerts.trackRead('a', pending, write, (id, failed) => failed ? failures.add(id) : failures.delete(id))
  const open = () => alerts.openAlert('#project/p/work/w', href => { target = href }, read)
  const first = open()
  assert.equal(target, '#project/p/work/w')
  await Promise.all([first, open()])
  assert.equal(writes, 1)
  assert.ok(failures.has('a'))
  assert.equal(alert.is_read, false)
  await read()
  assert.equal(writes, 2)
  assert.equal(failures.size, 0)
})
import * as chat from '../src/chat/actions.ts'

const project = { id: 'team', name: 'Studio', tasks: [], member_records: [{ id: 'me' }, { id: 'other' }] }
const room = { type: 'group', project_id: project.id, id: 'room', members: project.member_records }
const message = { chat_room_id: 'room', content: 'PDF 검수\n오늘까지', id: 'm' }

test('only a matching project group message can seed a task; already converted messages link back', () => {
  assert.deepEqual(chat.messageTask(project, room, message), {
    initial: { title: 'PDF 검수', detail: message.content, source_message_id: 'm' },
  })
  const linked = { ...project, tasks: [{ id: 'w', source_message_id: 'm' }] }
  assert.deepEqual(chat.messageTask(linked, room, message), { href: '#project/team/work/w' })
  for (const unsafe of [{ type: 'direct' }, { type: 'legacy' }, { members: [{ id: 'me' }] }, { project_wide: false }, { project_id: 'other' }, { id: 'private' }]) {
    assert.equal(chat.messageTask(linked, { ...room, ...unsafe }, message), null)
  }
})

test('Korean IME Enter, Shift+Enter and held keys cannot submit the composer', () => {
  const enter = { key: 'Enter', keyCode: 13 }
  assert.ok(chat.sendOnEnter(enter))
  for (const e of [{ isComposing: true }, { keyCode: 229 }, { shiftKey: true }, { repeat: true }, { key: 'x' }]) {
    assert.equal(chat.sendOnEnter({ ...enter, ...e }), false)
  }
})

test('directory opens return to global chat while project rooms return to that team', () => {
  assert.equal(chat.chatOrigin(project, '#chat'), '#chat')
  assert.equal(chat.chatOrigin(project, '#project/team/rooms'), '#project/team/rooms')
  assert.equal(chat.chatOrigin(project), '#project/team/rooms')
})

test('history search and context paths preserve room scope, literals and page offsets', () => {
  const base = '/chat/rooms/room/messages?'
  assert.equal(chat.historyPath('room', { q: '한글 & 100%', offset: 20 }), base + 'limit=20&offset=20&q=%ED%95%9C%EA%B8%80+%26+100%25')
  assert.equal(chat.historyPath('room', { around: 'msg' }), base + 'limit=21&around_id=msg')
})