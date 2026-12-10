import assert from 'node:assert/strict'
import test from 'node:test'
import { deadlineInfo, previewAttention, prioritizeDeadlines } from '../src/shared/deadlines.ts'

const now = new Date(2026, 11, 10, 23, 59)

test('describes dates relative to the current local calendar day', () => {
  assert.deepEqual(deadlineInfo('2026-12-08', now), { days: -2, kind: 'overdue', label: '2일 지남' })
  assert.deepEqual(deadlineInfo('2026-12-10', now), { days: 0, kind: 'today', label: '오늘 마감' })
  assert.deepEqual(deadlineInfo('2026-12-11', now), { days: 1, kind: 'upcoming', label: '내일 마감' })
  assert.deepEqual(deadlineInfo('2027-01-01', now), { days: 22, kind: 'upcoming', label: '22일 뒤' })
})

test('counts calendar days across a daylight saving transition', () => {
  assert.equal(deadlineInfo('2026-03-09', new Date(2026, 2, 7, 12))?.days, 2)
})

test('ignores missing and invalid calendar dates', () => {
  for (const due of [null, undefined, '', '2026-02-29', '2026-12-32', '2026-2-03', '2026-12-10T00:00:00Z', '2026-12-10\n']) {
    assert.equal(deadlineInfo(due, now), null)
  }
})

test('keeps overdue and today separate from upcoming without mutating the input', () => {
  const entries = [
    ['later', '2026-12-20', '할 일'],
    ['today', '2026-12-10', '할 일'],
    ['tomorrow', '2026-12-11', '진행 중'],
    ['completed', '2026-12-01', '완료'],
    ['overdue', '2026-12-09', '진행 중'],
    ['oldest', '2026-12-08', '진행 중'],
    ['undated', '', '할 일'],
    ['invalid', '2026-12-32', '할 일'],
  ].map(([id, due, status]) => ({ task: { id, due, status } }))
  const { attention, upcoming } = prioritizeDeadlines(Object.freeze(entries), entry => entry.task, now)
  assert.deepEqual(attention.map(({ item, deadline }) => [item.task.id, deadline.kind]), [
    ['oldest', 'overdue'], ['overdue', 'overdue'], ['today', 'today'],
  ])
  assert.deepEqual(upcoming.map(({ item }) => item.task.id), ['tomorrow', 'later'])
})

test('reserves an attention preview slot for today when overdue work fills the list', () => {
  const { attention } = prioritizeDeadlines(['2026-12-07', '2026-12-08', '2026-12-09', '2026-12-10'], due => ({ due, status: '할 일' }), now)
  assert.deepEqual(previewAttention(attention, 3).map(({ deadline }) => deadline.days), [-3, -2, 0])
  assert.deepEqual(previewAttention(attention.slice(0, 3), 2).map(({ deadline }) => deadline.days), [-3, -2])
})
