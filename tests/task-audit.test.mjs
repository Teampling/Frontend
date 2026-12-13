import assert from 'node:assert/strict'
import test from 'node:test'
import { build } from 'esbuild'
import { createRequire } from 'node:module'
import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'

async function load(path) {
  const { outputFiles } = await build({
    entryPoints: [path], bundle: true, write: false, platform: 'node',
    format: 'cjs', jsx: 'automatic', external: ['react'],
  })
  const mod = { exports: {} }
  new Function('module', 'exports', 'require', outputFiles[0].text)(mod, mod.exports, createRequire(import.meta.url))
  return mod.exports
}

const waiting = { id: 'w', title: '검수', author_id: 'author', assignee_ids: ['me'],
  status: '할 일', review_status: 'requested' }

test('review gates completion while leaving earlier states available to contributors', async () => {
  const { canMove, laneOf } = await load('src/tasks/model.ts')
  for (const review_status of ['requested', 'changes']) {
    const task = { ...waiting, review_status }
    assert.equal(canMove(task, 'me', '진행 중'), true)
    assert.equal(canMove(task, 'author', '할 일'), true)
    assert.equal(canMove(task, 'me', '완료'), false)
    assert.equal(canMove(task, 'observer', '진행 중'), false)
  }
  assert.equal(laneOf({ ...waiting, review_status: 'changes' }), '시작 전')
  assert.equal(laneOf({ ...waiting, status: '진행 중' }), '검토 요청')
})

test('a timed task becomes overdue at its Seoul cutoff on the same day', async () => {
  const { taskDeadline, teamTime } = await load('src/tasks/taskDates.ts')
  const task = { due: '2026-12-14', end_date: '2026-12-14T03:15:00Z', status: '진행 중', all_day: false }
  assert.equal(teamTime(task.end_date), '12:15')
  assert.equal(taskDeadline(task, new Date('2026-12-14T03:14:59Z')).kind, 'today')
  assert.equal(taskDeadline(task, new Date('2026-12-14T03:15:01Z')).kind, 'overdue')
  assert.equal(taskDeadline({ ...task, all_day: true }, new Date('2026-12-14T03:15:01Z')).kind, 'today')
  assert.equal(taskDeadline({ ...task, status: '완료' }, new Date('2026-12-14T03:15:01Z')), null)
})

test('link destination host is rendered visibly', async () => {
  const { SmartText } = await load('src/shared/ui/SmartText.tsx')
  const html = renderToStaticMarkup(createElement(SmartText, { text: '검수 https://example.org/path' }))
  assert.match(html, /class="smart-link-host">example\.org</)
  assert.match(html, /role="status"/)
})

test('source context queries only eligible group rooms and requires an exact room and message match', async t => {
  const { findTaskConversation } = await load('src/tasks/model.ts')
  const project = { id: 'p', tasks: [{ source_message_id: 'm' }] }
  const fetch = t.mock.method(globalThis, 'fetch', async url => Response.json({ data: url.endsWith('/rooms') ? [
    { id: 'private', project_id: 'p', type: 'direct', project_wide: true },
    { id: 'outside', project_id: 'q', type: 'group', project_wide: true },
    { id: 'subset', project_id: 'p', type: 'group', project_wide: false },
    { id: 'eligible', project_id: 'p', type: 'group', project_wide: true },
  ] : [
    { id: 'wrong-room', chat_room_id: 'private' },
    { id: 'm', chat_room_id: 'eligible' },
  ] }))
  const result = await findTaskConversation(project, 'm', new AbortController().signal)
  assert.equal(result.roomId, 'eligible')
  assert.deepEqual(result.messages.map(message => message.id), ['m'])
  assert.deepEqual(fetch.mock.calls.map(call => call.arguments[0]), [
    '/api/chat/projects/p/rooms',
    '/api/chat/rooms/eligible/messages?limit=21&around_id=m',
  ])
})

test('timed date edits keep Seoul clock time and omit unchanged timestamp fields', async () => {
  const { timedDateChanges } = await load('src/tasks/taskDates.ts')
  const task = { start_at: '2026-12-13T23:12:34Z', start_date: '2026-12-14', due: '2026-12-14', end_date: '2026-12-14T03:15:42Z' }
  assert.deepEqual(timedDateChanges(task, { start: '2026-12-14', due: '2026-12-14', dueTime: '12:15' }), {})
  assert.deepEqual(timedDateChanges(task, { start: '2026-12-14', due: '2026-12-15', dueTime: '12:15' }), {
    end_date: '2026-12-15T12:15:42+09:00',
  })
  assert.deepEqual(timedDateChanges(task, { start: '2026-12-13', due: '2026-12-14', dueTime: '12:30' }), {
    start_date: '2026-12-13T08:12:34+09:00', end_date: '2026-12-14T12:30:00+09:00',
  })
})
