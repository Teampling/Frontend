import assert from 'node:assert/strict'
import test from 'node:test'
import { build } from 'esbuild'
import { createRequire } from 'node:module'
import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'

const fixture = [
  { work_id: 'poster', work_title: '최종 포스터', attachment_id: 'blob2', event_id: 'post2', upload_ordinal: 2, approved: false, latest: true, review_status: 'requested' },
  { work_id: 'poster', work_title: '최종 포스터', attachment_id: 'blob1', event_id: 'post1', upload_ordinal: 1, approved: false, latest: false, review_status: 'invalidated' },
  { work_id: 'draft', work_title: '초안', attachment_id: 'blob3', event_id: 'draft1', upload_ordinal: 1, approved: true, latest: true, review_status: 'approved' },
  { work_id: 'cover', work_title: '표지', attachment_id: 'blob4', event_id: 'cover1', upload_ordinal: 1, approved: true, latest: true, review_status: 'approved' },
  { work_id: 'final', work_title: '마감 보고', attachment_id: 'blob5', event_id: 'final1', upload_ordinal: 1, approved: true, latest: true, review_status: 'approved' },
].map(file => ({ ...file, filename: '같은 이름.pdf', version: 1, size_bytes: 1024,
  created_at: '2026-12-15T12:00:00.100001Z', content_type: 'application/pdf' }))
const plan = { plan: { conditions: [
  { id: 'stale', kind: 'file', work_id: 'poster', event_id: 'post1' },
  { id: 'wrong-kind', kind: 'link', work_id: 'draft', event_id: 'draft1' },
  { id: 'wrong-work', kind: 'file', work_id: 'draft', event_id: 'cover1' },
  { id: 'ready', kind: 'file', work_id: 'final', event_id: 'final1' },
] }, checks: [{ id: 'stale', issue: 'superseded' }, { id: 'wrong-kind', issue: null },
  { id: 'wrong-work', issue: null }, { id: 'ready', issue: null }] }

const mod = (async () => {
  const result = await build({ entryPoints: ['src/projects/ProjectFiles.tsx'], bundle: true, write: false, packages: 'external',
    format: 'cjs', platform: 'node', jsx: 'automatic', loader: { '.css': 'empty' }, define: { 'import.meta.env': '{}' } })
  const module = { exports: {} }
  new Function('module', 'exports', 'require', result.outputFiles[0].text)(module, module.exports, createRequire(import.meta.url))
  return module.exports
})()
const ids = groups => groups.map(group => group.map(file => file.attachment_id))

test('title search keeps both same-name v1 uploads in stable ordinal order', async () => {
  const { fileGroups } = await mod
  assert.deepEqual(ids(fileGroups([fixture[1], fixture[0], ...fixture.slice(2)], '  최종 포스터  ')), [['blob2', 'blob1']])
  assert.equal(fileGroups(fixture, '같은 이름').flat().length, 5)
  assert.deepEqual(ids(fileGroups([{ ...fixture[0], work_title: undefined }], '이전 서버', {
    taskTitles: new Map([['poster', '이전 서버']]),
  })), [['blob2']])
})

test('submission filter only lists eligible exact file pins, separately from approval and review', async () => {
  const { fileGroups, submissionPins } = await mod
  const pins = submissionPins(plan)
  const show = (filter, query = '') => ids(fileGroups(fixture, query, { filter, pins }))
  assert.deepEqual(show('submission'), [['blob5']])
  assert.deepEqual(show('submission', '포스터'), [])
  assert.deepEqual(show('requested'), [['blob2']])
  assert.deepEqual(show('approved'), [['blob3'], ['blob4'], ['blob5']])
  assert.deepEqual(show('all', '포스터'), [['blob2', 'blob1']])
  assert.deepEqual(ids(fileGroups(fixture, '', { filter: 'submission' })), [])
  assert.deepEqual(ids(fileGroups(fixture, '', { filter: 'submission', pins: submissionPins({ ...plan, checks: [] }) })), [])
})

test('same-name file rows expose upload ordinals, independent review and pin labels, and named downloads', async () => {
  const { FileRow } = await mod
  const row = (file, pin) => renderToStaticMarkup(createElement(FileRow, { file, pin, projectId: 'p' }))
  const current = row(fixture[0])
  assert.match(current, /2번째 업로드/)
  assert.doesNotMatch(current, /최신 첨부|이전 첨부/)
  assert.match(current, /검토 중/)
  assert.match(current, /결과 설명 1번째 수정본/)
  assert.match(current, /12월 15일 \(화\) 오후 9:00/)
  assert.match(current, /같은 이름\.pdf \(2번째 업로드\) 다운로드/)
  const previous = row(fixture[1], 'needs-check')
  assert.match(previous, /1번째 업로드/)
  assert.match(previous, /다시 검토 필요/)
  assert.match(previous, /완료 파일 다시 확인 필요/)
  assert.match(previous, /같은 이름\.pdf \(1번째 업로드\) 다운로드/)
  assert.doesNotMatch(row(fixture[2]), /완료할 파일/)
  assert.match(row(fixture[4], 'ready'), /완료할 파일/)
})

test('one failed or missing condition blocks the submission badge for the same upload', async () => {
  const { fileGroups, submissionPins } = await mod
  const binding = { id: 'second', kind: 'file', work_id: 'final', event_id: 'final1' }
  for (const issue of ['size', undefined, null]) {
    for (const conditions of [[binding, ...plan.plan.conditions], [...plan.plan.conditions, binding]]) {
      const checks = issue === undefined ? plan.checks : [...plan.checks, { id: binding.id, issue }]
      const pins = submissionPins({ plan: { conditions }, checks })
      assert.equal(pins.get('final/final1'), issue === null ? 'ready' : 'needs-check')
      assert.equal(fileGroups(fixture, '', { filter: 'submission', pins }).length, issue === null ? 1 : 0)
    }
  }
})
