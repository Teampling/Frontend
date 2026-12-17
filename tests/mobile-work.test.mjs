import assert from 'node:assert/strict'
import { createRequire } from 'node:module'
import test from 'node:test'
import { build } from 'esbuild'
import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'

async function load(path) {
  const { outputFiles } = await build({
    entryPoints: [path], bundle: true, write: false, platform: 'node', format: 'cjs', jsx: 'automatic', external: ['react'],
  })
  const mod = { exports: {} }
  new Function('module', 'exports', 'require', outputFiles[0].text)(mod, mod.exports, createRequire(import.meta.url))
  return mod.exports
}

test('Seoul plans default to all day and allow midnight through 23:59', async () => {
  const { planDates } = await load('src/tasks/taskDates.ts')
  const dates = { start: '2026-12-15', due: '2026-12-15' }
  assert.deepEqual(planDates(dates), {
    all_day: true, start_date: '2026-12-15T00:00:00+09:00', end_date: '2026-12-15T23:59:59+09:00',
  })
  assert.deepEqual(planDates({ ...dates, startTime: '00:00', dueTime: '23:59' }), {
    all_day: false, start_date: '2026-12-15T00:00:00+09:00', end_date: '2026-12-15T23:59:00+09:00',
  })
})

test('preflight accepts a supported file at 10 MiB and rejects unsupported formats and larger files', async () => {
  const { attachmentError, attachmentLimit } = await load('src/tasks/taskAttachments.ts')
  assert.equal(attachmentLimit, 10 * 1024 * 1024)
  assert.equal(attachmentError({ name: '보고서.PDF', type: '', size: attachmentLimit }), '')
  assert.match(attachmentError({ name: 'art.png', type: 'image/png', size: attachmentLimit + 1 }), /10 MiB/)
  for (const name of ['발표.pptx', '보고.hwpx', 'art.svg']) {
    assert.match(attachmentError({ name, type: 'image/png', size: 1 }), /결과 링크/)
  }
})

test('review resolves only the request snapshot and its earlier exact result version', async () => {
  const { reviewSnapshot } = await load('src/tasks/taskReview.ts')
  const event = (id, kind, version, attrs) => ({
    id: String(id), kind, version, created_at: `2026-12-15T00:00:0${id}Z`, ...attrs,
  })
  const events = [
    event(1, 'result', 2, { url: 'https://example.test/v2' }),
    event(2, 'changes', 2, { body: '이전 피드백' }),
    event(3, 'request', 2, { attachment_id: 'original' }),
    event(4, 'result', 3, { url: 'https://example.test/new' }),
    event(5, 'attachment', null, { attachment_id: 'new' }),
  ]
  const data = { events: events.reverse(), review_request_id: '3' }
  const snapshot = reviewSnapshot(data)
  assert.equal(snapshot.request.attachment_id, 'original')
  assert.equal(snapshot.result.url, 'https://example.test/v2')
  assert.equal(snapshot.changes.body, '이전 피드백')
  assert.equal(reviewSnapshot({ ...data, review_request_id: '9' }), undefined)
})

test('PDF preflight rejects invalid, interactive and escaped active content before upload', async () => {
  const { pdfPreflight } = await load('src/tasks/taskAttachments.ts')
  const pdf = content => new Blob([`%PDF-1.4\n1 0 obj << /Type /Catalog /Page ${content} >> endobj\nstartxref\n42\n%%EOF\n`])
  assert.equal(await pdfPreflight(pdf('')), '')
  assert.match(await pdfPreflight(pdf('/Open#41ction 2 0 R')), /정적 PDF/)
  assert.match(await pdfPreflight(new Blob(['not a document'])), /정적 PDF/)
})

test('approval requires the pinned file and external result to be available', async () => {
  const { canApproveSource, reviewSource } = await load('src/tasks/taskReview.ts')
  const request = { attachment_id: 'file', url: 'https://example.test/current' }
  const source = reviewSource({ request })
  assert.equal(canApproveSource(source, false, true), false)
  assert.equal(canApproveSource(source, true, false), false)
  assert.equal(canApproveSource(source, true, true), true)
  assert.equal(canApproveSource(reviewSource({ request: { url: 'https://user@example.test/current' } }), false, true), false)
  assert.equal(canApproveSource(reviewSource({ request: {}, result: { body: '검토할 결과' } }), false, false), true)
  assert.equal(canApproveSource(reviewSource({ request: { ...request, version: 8 } }), true, true), false)
  assert.equal(canApproveSource(reviewSource(undefined), false, false), false)
})

test('the task label uses the real work number or the category', async () => {
  const { taskLabel, reviewLabel } = await load('src/tasks/taskReview.ts')
  assert.equal(taskLabel({ id: 'deadbeef', work_number: 19 }, '할 일'), '#19')
  for (const work_number of [undefined, 0, -2, 1.5]) {
    assert.equal(taskLabel({ id: 'deadbeef', work_number }, '할 일'), '할 일')
  }
  assert.equal(reviewLabel({ review_status: 'approved' }), '검토 완료')
  assert.equal(reviewLabel({ review_status: 'requested' }), '검토 대기')
  assert.equal(reviewLabel({ review_status: 'changes' }), '수정 요청')
})

test('the current review shows its version, connected artifact and reasons, with reviewer-only decisions', async () => {
  const { TaskReviewPanel } = await load('src/tasks/TaskReviewPanel.tsx')
  const props = {
    title: '표지 검토', projectId: 'p', taskId: 't', phase: 'ready',
    requester: '지우', reviewer: '서윤', remaining: 0,
    snapshot: {
      request: { version: 3, body: '인쇄 여백을 확인해 주세요.', attachment_id: 'private', filename: '인쇄용.pdf', content_type: 'application/pdf' },
      result: { body: '표지 최종본' },
      changes: { body: '아래쪽 여백이 좁아요.' },
    },
  }
  const reviewer = renderToStaticMarkup(createElement(TaskReviewPanel, { ...props, decide: true }))
  assert.match(reviewer, /v3/)
  assert.match(reviewer, /인쇄 여백을 확인해 주세요/)
  assert.match(reviewer, /아래쪽 여백이 좁아요/)
  assert.ok(reviewer.indexOf('인쇄용.pdf') < reviewer.indexOf('인쇄 여백을 확인해 주세요'))
  assert.match(reviewer, /<button[^>]+disabled=""[^>]*>이 파일 승인/)
  assert.doesNotMatch(reviewer, /private/)
  const observer = renderToStaticMarkup(createElement(TaskReviewPanel, { ...props, decide: false }))
  assert.doesNotMatch(observer, /<button[^>]*>(?:이 파일 승인|이 결과 승인|수정 요청하기)/)
})

test('dates use one Korean shape with weekday and Seoul time', async () => {
  const { formatKoreanDate } = await load('src/tasks/taskDates.ts')
  assert.equal(formatKoreanDate('2026-12-25'), '12월 25일 (금)')
  assert.equal(formatKoreanDate('2026-12-25T10:00:00Z', { time: true }), '12월 25일 (금) 19:00')
  assert.match(formatKoreanDate('2027-01-05'), /1월 5일 \(화\)/)
})
