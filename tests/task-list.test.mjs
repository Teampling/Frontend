import assert from 'node:assert/strict'
import test from 'node:test'
import { assignment, matchesTaskRelation, orderMyTasks, sortTasks, workIsRelevant } from '../src/tasks/taskList.ts'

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

test('assigned wins when author is also a collaborator; no duplicates', () => {
  const task = { author_id: 'a', assignee_ids: ['a', 'b'] }
  assert.equal(assignment(task, 'a'), 'mine')
  assert.equal(assignment({ ...task, assignee_ids: ['b'] }, 'a'), 'sent')
  assert.equal(assignment({ ...task, assignee_ids: [] }, 'a'), 'unassigned')
  assert.equal(assignment(task, 'c'), null)
})

test('fallback personal feed retains pending reviews but not resolved review-only tasks', () => {
  const review = { author_id: 'b', reviewer_id: 'a', review_status: 'requested', assignee_ids: ['c'] }
  assert.equal(workIsRelevant(review, 'a'), true)
  assert.equal(workIsRelevant({ ...review, review_status: 'approved' }, 'a'), false)
  assert.equal(workIsRelevant(review, 'c'), true)
  assert.equal(workIsRelevant(review, 'd'), false)
})

test('review is independent from authorship and only active for the requested reviewer', () => {
  const task = { author_id: 'me', assignee_ids: ['other'], reviewer_id: 'me', review_status: 'requested' }
  assert.equal(matchesTaskRelation(task, 'review', 'me'), true)
  assert.equal(matchesTaskRelation(task, 'delegated', 'me'), true)
  assert.equal(matchesTaskRelation(task, 'review', 'other'), false)
  assert.equal(matchesTaskRelation({ ...task, author_id: 'other' }, 'review', 'me'), true)
  for (const review_status of ['none', 'approved', 'changes', undefined]) {
    assert.equal(matchesTaskRelation({ ...task, review_status }, 'review', 'me'), false)
  }
  assert.equal(matchesTaskRelation({ review_status: 'requested' }, 'review'), false)
})

test('sort options reorder open work and keep completed work last', () => {
  const rows = [
    { task: { id: 'b', title: '나중', due: '2026-12-20', status: '진행 중' } },
    { task: { id: 'a', title: '가나다', due: '2026-12-10', status: '할 일' } },
    { task: { id: 'done', title: '완료', due: '2026-12-01', status: '완료' } },
    { task: { id: 'review', title: '검토', due: '2026-12-15', status: '진행 중', review_status: 'requested' } },
  ]
  const sorted = sort => sortTasks(rows, sort).map(({ task }) => task.id)
  assert.deepEqual(sorted('due-desc'), ['b', 'review', 'a', 'done'])
  assert.deepEqual(sorted('title'), ['a', 'review', 'b', 'done'])
  assert.deepEqual(sorted('status'), ['a', 'b', 'review', 'done'])
  assert.deepEqual(sorted('due'), ['a', 'review', 'b', 'done'])
})
