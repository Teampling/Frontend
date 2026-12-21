import assert from 'node:assert/strict'
import test from 'node:test'
import { deadlineInfo, previewAttention, prioritizeDeadlines, formatDayLabel as deadlineDay, formatDateTimeLabel as deadlineTime } from '../src/shared/deadlines.ts'
import { formatDateTimeLabel, formatDayLabel } from '../src/shared/dates.ts'

const now = new Date(2026, 11, 10, 23, 59)

test('describes dates relative to the current local calendar day', () => {
  assert.deepEqual(deadlineInfo('2026-12-08', now), { days: -2, kind: 'overdue', label: '2일 지남', dateLabel: '12월 8일 (화)', fullLabel: '12월 8일 (화) · 2일 지남' })
  assert.deepEqual(deadlineInfo('2026-12-10', now), { days: 0, kind: 'today', label: '오늘 마감', dateLabel: '12월 10일 (목)', fullLabel: '12월 10일 (목) · 오늘 마감' })
  assert.deepEqual(deadlineInfo('2026-12-11', now), { days: 1, kind: 'upcoming', label: '내일 마감', dateLabel: '12월 11일 (금)', fullLabel: '12월 11일 (금) · 내일 마감' })
  assert.deepEqual(deadlineInfo('2027-01-01', now), { days: 22, kind: 'upcoming', label: '22일 뒤', dateLabel: '1월 1일 (금)', fullLabel: '1월 1일 (금) · 22일 뒤' })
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

test('formats calendar dates and Seoul timestamps with a weekday', () => {
  assert.equal(formatDayLabel('2026-12-25'), '12월 25일 (금)')
  assert.equal(formatDayLabel('2026-12-25', true), '2026년 12월 25일 (금)')
  assert.equal(formatDayLabel('2026-02-29'), '2026-02-29')
  assert.equal(formatDateTimeLabel('2026-12-25T06:00:00Z'), '12월 25일 (금) 오후 3:00')
})

test('deadline and calendar entry points share the same formatters', () => {
  assert.equal(deadlineDay, formatDayLabel)
  assert.equal(deadlineTime, formatDateTimeLabel)
  assert.equal(deadlineInfo('2024-02-29', now).dateLabel, '2월 29일 (목)')
  assert.equal(deadlineTime('not-a-date'), 'not-a-date')
})
