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
import * as model from '../src/chat/model.ts'
import { apiErrorFromResponse, apiErrorMessage, friendlyApiErrorMessage } from '../src/api/errorMessage.ts'

test('outgoing bubbles settle on echo and unknown ones reconcile against history', () => {
  const bubble = { id: 'o1', roomId: 'room', text: '네', status: 'failed', sentAt: 1000 }
  const other = { ...bubble, id: 'o2', text: '확인했어요', status: 'sending' }
  assert.deepEqual(model.settleOutgoing([bubble, other], 'room', '네'), [other])
  assert.deepEqual(model.settleOutgoing([bubble], 'other-room', '네'), [bubble])
  const unknown = { ...bubble, status: 'unknown', sentAt: Date.parse('2026-12-17T10:00:00Z') }
  const delivered = [{ content: '네', created_at: '2026-12-17T10:00:05Z' }]
  assert.deepEqual(model.reconcileOutgoing([unknown], 'room', delivered), [])
  assert.deepEqual(model.reconcileOutgoing([unknown], 'room', []), [unknown])
  assert.deepEqual(model.reconcileOutgoing([bubble], 'room', delivered), [bubble])
})

test('presence label names viewers and chat times use the Seoul day', () => {
  assert.equal(model.presenceLabel([]), '')
  assert.equal(model.presenceLabel(['김도윤']), '대화 보는 중: 김도윤')
  assert.equal(model.presenceLabel(['김도윤', '박서연', '이하늘']), '대화 보는 중: 김도윤, 박서연 외 1명')
  const now = new Date('2026-12-17T03:00:00Z') // 12:00 in Seoul
  assert.equal(model.chatTime('2026-12-17T01:30:00Z', now), '오전 10:30')
  assert.equal(model.chatTime('2026-12-16T01:30:00Z', now), '어제')
  assert.equal(model.chatTime('2026-12-25T01:30:00Z', now), '12월 25일 (금)')
  assert.equal(model.chatTime('2025-12-25T01:30:00Z', now), '2025년 12월 25일 (목)')
  assert.equal(model.chatTime('not-a-date', now), '')
})

test('history search highlights matches and labels its range', () => {
  assert.deepEqual(chat.highlightParts('PDF 검수와 pdf 공유', 'pdf'), [
    { text: 'PDF', match: true }, { text: ' 검수와 ', match: false },
    { text: 'pdf', match: true }, { text: ' 공유', match: false },
  ])
  assert.deepEqual(chat.highlightParts('내용', '  '), [{ text: '내용', match: false }])
  assert.equal(chat.historyRangeLabel(0, 3), '검색 결과 3개')
  assert.match(chat.historyRangeLabel(0, 20), /최근 결과부터 1–20번째/)
  assert.match(chat.historyRangeLabel(20, 5), /검색 결과 25개 중 최근 결과부터 21–25번째/)
  assert.equal(chat.historyRangeLabel(40, 0), '더 오래된 검색 결과가 없어요.')
})

test('server and validation errors become Korean user sentences', () => {
  assert.equal(apiErrorFromResponse(500, null).message, '서버에서 문제가 생겼어요. 잠시 뒤에 다시 시도해 주세요.')
  assert.equal(apiErrorFromResponse(422, {
    code: 'VALIDATION_ERROR', message: 'Invalid request',
    data: [{ type: 'missing', loc: ['body', 'email'], msg: 'Field required' }],
  }).message, '이메일을 입력해 주세요.')
  assert.equal(apiErrorFromResponse(422, {
    code: 'VALIDATION_ERROR', message: 'Invalid request',
    data: [{ type: 'string_too_short', loc: ['body', 'password'], msg: 'String should have at least 8 characters', ctx: { min_length: 8, limit_value: 8 } }],
  }).message, '비밀번호는 8자 이상 입력해 주세요.')
  assert.equal(friendlyApiErrorMessage(404, 'NOT_FOUND', 'Member[123e4567-e89b-12d3-a456-426614174000]을(를) 찾을 수 없습니다.'),
    '회원을 찾을 수 없어요.')
  assert.equal(friendlyApiErrorMessage(400, 'BAD_REQUEST', '스킬 생성 중 DB 무결성 오류가 발생했습니다: duplicate key'),
    '요청 내용을 확인하고 다시 시도해 주세요.')
  assert.equal(friendlyApiErrorMessage(409, 'DUPLICATE_REVISION_ISSUE', '같은 수정 지적이 이미 등록되어 있습니다.'),
    '같은 수정 요청이 이미 등록되어 있어요.')
  assert.equal(friendlyApiErrorMessage(401, 'UNAUTHORIZED', '이메일 또는 비밀번호가 일치하지 않습니다.'),
    '이메일 또는 비밀번호가 일치하지 않아요.')
  assert.equal(friendlyApiErrorMessage(403, 'FORBIDDEN', 'Forbidden'), '이 작업을 할 권한이 없어요.')
  assert.equal(apiErrorMessage(new Error('알림 목록이 바뀌었어요. 다시 불러와 주세요.')),
    '알림 목록이 바뀌었어요. 다시 불러와 주세요.')
  assert.equal(apiErrorMessage(new TypeError('Failed to fetch')),
    '요청을 처리하지 못했어요. 다시 시도해 주세요.')
})
