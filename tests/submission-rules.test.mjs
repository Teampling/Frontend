import assert from 'node:assert/strict'
import test from 'node:test'
import { kstValue, propose } from '../src/submission/rules.ts'

test('proposes team files and individual confirmations from Korean instructions', () => {
  const draft = propose('팀별 제출\n파일명: 3조_최종.pdf\n형식 PDF, 10MB 이하\n마감: 2026년 12월 21일 오후 5시\n제출처: LMS\n각자 기여도를 제출하세요.\n공유 링크를 제출하세요.')
  assert.equal(draft.deadline, '2026-12-21T17:00')
  assert.equal(draft.destination, 'LMS')
  assert.deepEqual(draft.conditions.map(item => item.kind), ['file', 'individual', 'link'])
  assert.equal(draft.conditions[0].filename, '3조_최종.pdf')
  assert.equal(draft.conditions[0].max_bytes, 10 * 1024 * 1024)
})

test('leaves invalid dates blank and treats local input as KST', () => {
  assert.equal(propose('마감: 2026-02-30 17:00').deadline, '')
  assert.equal(kstValue('2026-12-21T08:00:00Z'), '2026-12-21T17:00')
})

test('keeps individual file instructions personal and prefers the labeled deadline', () => {
  const draft = propose('OT: 2026-12-15 13:00\n마감: 2026-12-21 18:30\n각자 PDF 파일을 제출하세요.')
  assert.equal(draft.deadline, '2026-12-21T18:30')
  assert.deepEqual(draft.conditions.map(item => item.kind), ['individual'])
})

test('rounds strict and inclusive submission limits to the last allowed byte', () => {
  const maxBytes = instruction => propose('팀별 PDF 제출 ' + instruction).conditions[0].max_bytes
  assert.equal(maxBytes('1.1 MiB 미만'), 1_153_433)
  assert.equal(maxBytes('1.1 MiB 이하'), 1_153_433)
  assert.equal(maxBytes('1 MiB 미만'), 1_048_575)
  assert.equal(maxBytes('1 MiB 이하'), 1_048_576)
})
