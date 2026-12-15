import test from 'node:test'
import assert from 'node:assert/strict'
import { build } from 'esbuild'
import { createRequire } from 'node:module'

async function load(entry) {
  const result = await build({ entryPoints: ['src/' + entry], bundle: true, write: false, packages: 'external',
    format: 'cjs', platform: 'node', jsx: 'automatic', loader: { '.css': 'empty' }, define: { 'import.meta.env': '{}' } })
  const mod = { exports: {} }
  new Function('module', 'exports', 'require', result.outputFiles[0].text)(mod, mod.exports, createRequire(import.meta.url))
  return mod.exports
}
const share = await load('projects/ProgressShare.tsx')
const now = new Date('2026-12-15T12:00+09:00')
const work = { id: 'a', title: '인쇄본', status: '진행 중', due: '2026-12-15', assignee_ids: ['one'],
  end_date: '2026-12-15T16:30+09:00', reviewer_id: 'two', review_status: 'requested', detail: '비밀 메모' }
const project = { id: 'p', name: '졸업전시', member_records: [{ id: 'one', username: '하늘' }, { id: 'two', username: '서윤' }],
  tasks: [work, { ...work, id: 'b', title: '도록', assignee_ids: [], review_status: 'none' },
    { ...work, id: 'c', title: '캡션', due: '2026-12-16', review_status: 'none', all_day: true },
    { ...work, id: 'd', title: '현수막', status: '완료', review_status: 'approved' }],
  dependencies: [{ work_id: 'b', upstream_id: 'c' }] }
const options = { mode: 'today', ids: ['a', 'b'], names: [], includeProject: false }

test('one timed action per task, reviewer opt-in, dependencies and no invented assignee', () => {
  const text = share.progressText(project, now, options)
  assert.equal(text.split('\n').length, 3)
  assert.match(text, /오늘 16:30까지 · 인쇄본 → 검토자/)
  assert.match(text, /도록.*담당.*캡션.*먼저/)
  assert.doesNotMatch(text, /서윤|하늘|졸업전시|비밀|0건|서울 기준/)
  const named = share.progressText(project, now, { ...options, names: ['two'], includeProject: true })
  assert.match(named, /졸업전시/)
  assert.match(named, /서윤님.*확인/)
  assert.doesNotMatch(named, /하늘/)
})

test('modes, urgent order, more than six choices, pinning and redaction', () => {
  const many = { ...project, tasks: [...project.tasks, ...Array.from({ length: 7 }, (_, i) => ({ ...work,
    id: 'more' + i, title: '출력' + i, review_status: 'none' })), { ...work, id: 'late', due: '2026-12-14', all_day: true }] }
  const rows = share.shareRows(many, now, 'today')
  assert.deepEqual(rows.slice(0, 2).map(row => row.id), ['late', 'a'])
  assert.ok(rows.length > 7)
  assert.deepEqual(share.defaultRows(share.shareRows(project, now, 'today')), ['a', 'b'])
  assert.deepEqual(share.defaultRows(share.shareRows(project, now, 'meeting')).sort(), ['a', 'b', 'c', 'd'])
  const text = share.progressText(many, now, { ...options, ids: ['a', 'more6'], pin: 'more6' })
  assert.match(text.split('\n')[1], /출력6/)
  const danger = { ...project, name: '홈 docs.test/xyz', tasks: [{ ...work, title: '초안 내선 1234 test.ac.kr/form 010-1234-5678 서윤 a@b.co' }] }
  const safe = share.progressText(danger, now, { ...options, includeProject: true })
  assert.doesNotMatch(safe, /1234|docs|test|5678|서윤|@/)
  assert.match(safe, /비공개/)
})

test('re-review, deleted work and deadline rollover are visible before copy, edits stay exact', () => {
  const old = { ...project, tasks: [{ ...work, review_status: 'changes' }, project.tasks[1]] }
  const changed = share.shareChanges(old, project, now, now, options)
  assert.match(changed[0], /이전: .*인쇄본.*보완[^\n]*\n변경: .*인쇄본.*확인/)
  assert.match(share.shareChanges(project, old, now, new Date('2026-12-16T01:00+09:00'), options).join(' '), /지남/)
  assert.match(share.shareChanges(project, { ...project, tasks: [] }, now, now, options).join(' '), /삭제/)
  assert.equal(share.progressText(project, now, { ...options, draft: '수동\n편집 ' }), '수동\n편집 ')
})
