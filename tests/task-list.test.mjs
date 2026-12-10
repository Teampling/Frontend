import assert from 'node:assert/strict'
import test from 'node:test'
import { matchesTaskRelation, orderMyTasks } from '../src/tasks/taskList.ts'

test('My Tasks filters distinguish assignees from authors without excluding their overlap', () => {
  const tasks = [
    { id: 'assigned', assignee_ids: ['other', 'me'], author_id: 'other' },
    { id: 'authored', assignee_ids: ['other'], author_id: 'me' },
    { id: 'both', assignee_ids: ['me'], author_id: 'me' },
    { id: 'unassigned', author_id: 'me' },
  ]
  const ids = (relation, memberId = 'me') => tasks.filter(task => matchesTaskRelation(task, relation, memberId)).map(task => task.id)

  assert.deepEqual(ids('assigned'), ['assigned', 'both'])
  assert.deepEqual(ids('authored'), ['authored', 'both', 'unassigned'])
  assert.deepEqual(ids('all'), ['assigned', 'authored', 'both', 'unassigned'])
  assert.deepEqual(ids('assigned', ''), [])
  assert.deepEqual(ids('authored', ''), [])
})

const entry = (id, due = '', status = '할 일') => ({ task: { id, due, status } })
const ids = entries => entries.map(({ task }) => task.id)

test('open work is ordered overdue, today, upcoming, then undated', () => {
  const entries = [
    entry('undated'), entry('later', '2027-01-02'), entry('today', '2026-12-10'),
    entry('overdue', '2026-12-09', '진행 중'), entry('soon', '2026-12-11'),
  ]
  assert.deepEqual(ids(orderMyTasks(entries)), ['overdue', 'today', 'soon', 'later', 'undated'])
  assert.deepEqual(ids(entries), ['undated', 'later', 'today', 'overdue', 'soon'])
})

test('completed work follows open work while equivalent rows keep their source order', () => {
  const entries = [
    entry('done-first', '2026-12-11', '완료'), entry('same-date-first', '2026-12-12'),
    entry('done-second', '2026-12-01', '완료'), entry('undated'), entry('same-date-second', '2026-12-12'),
  ]
  assert.deepEqual(ids(orderMyTasks(entries)), ['same-date-first', 'same-date-second', 'undated', 'done-first', 'done-second'])
})
