import assert from 'node:assert/strict'
import { createRequire } from 'node:module'
import test from 'node:test'
import { build } from 'esbuild'
import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'

const { outputFiles } = await build({
  stdin: { contents: `
    export * from './src/revisions/revisionEvents'
    export * from './src/tasks/taskReview'
    export * from './src/tasks/TaskActivity'
    export * from './src/tasks/ActivityFeed'
    export * from './src/tasks/TaskReviewPanel'
    export * from './src/revisions/RevisionForms'
    export * from './src/revisions/RevisionPanel'
    export * from './src/api/client'
  `, resolveDir: process.cwd() },
  platform: 'node', bundle: true, write: false, format: 'cjs', jsx: 'automatic',
  loader: { '.css': 'empty' }, external: ['react', 'react-dom'],
})
const mod = { exports: {} }
new Function('module', 'exports', 'require', outputFiles[0].text)(mod, mod.exports, createRequire(import.meta.url))
const ux = mod.exports
const render = (component, props) => renderToStaticMarkup(createElement(component, props))
const event = (id, kind, extra = {}) => ({
  id: String(id), kind, actor_id: 'owner', created_at: `2026-12-15T00:00:00.00000${id}Z`, body: '', ...extra,
})
const image = { attachment_id: 'a', filename: '표지.png', content_type: 'image/png' }
const upload = event(1, 'attachment', image)
const result = event(2, 'result', { version: 1, body: '표지 설명' })
const request = event(3, 'request', { ...image, version: 1, reviewer_id: 'reviewer', body: '봐 주세요' })
const project = { id: 'p', member_records: [{ id: 'owner', username: '지우' }, { id: 'reviewer', username: '서윤' }] }
const task = { id: 'w', title: '표지', assignee_ids: ['owner'], reviewer_id: 'reviewer', status: '진행 중' }

test('only unresolved required issues block approval, including legacy rows and responses waiting for confirmation', () => {
  const issues = [{ required: false, status: 'open' }, { required: true, status: 'resolved' }]
  assert.equal(ux.hasOpenRevisions(issues), false)
  assert.equal(ux.requiredRemaining([...issues, { status: 'open' }, { required: true, status: 'responded' }]), 2)
})

test('a new material after a decision is not a human rejection, even in the same millisecond', () => {
  const feedback = event(4, 'changes', { actor_id: 'reviewer', body: '여백' })
  const replacement = event(5, 'attachment', { ...image, attachment_id: 'b' })
  assert.equal(ux.currentChange([feedback, upload, request]), feedback)
  assert.equal(ux.currentChange([replacement, feedback, upload, request]), undefined)
  assert.equal(ux.currentChange([event(6, 'approve'), feedback]), undefined)
  assert.equal(ux.currentChange([event(7, 'result'), feedback]), undefined)
})

test('current review is the default source, not three copies of its attachment, result and request', () => {
  const other = event(0, 'attachment', { ...image, attachment_id: 'old' })
  assert.deepEqual(ux.revisionSources([other, upload, result, request], request), [request, other])
  assert.deepEqual(ux.revisionSources([upload, result, { ...request, attachment_id: null }], request), [request])
})
test('a departed reviewer does not trap the next review request', () => {
  const waiting = { review_status: 'requested', reviewer_id: 'reviewer' }
  assert.equal(ux.waitingForActiveReviewer(waiting, project), true)
  assert.equal(ux.waitingForActiveReviewer(waiting, { ...project, member_records: [{ id: 'owner' }] }), false)
  assert.equal(ux.waitingForActiveReviewer(waiting, { ...project, member_records: undefined }), true)
})

test('authorized people can reassign an abandoned issue and the current reviewer can resolve it', () => {
  const issue = { id: 'issue', owner_id: 'previous', reviewer_id: 'previousReviewer', required: true, status: 'open',
    revision: 1, source: upload, region: '하단', requested_change: '여백을 고쳐 주세요' }
  const props = { project, task: { ...task, author_id: 'reviewer' }, workId: 'w', events: [], memberId: 'reviewer' }
  assert.match(render(ux.RevisionPanel, { ...props, issues: [issue] }), /수정 담당 바꾸기/)
  assert.doesNotMatch(render(ux.RevisionPanel, { ...props, memberId: 'owner', issues: [issue] }), /수정 담당 바꾸기/)
  assert.match(render(ux.RevisionPanel, { ...props, issues: [{ ...issue, status: 'responded' }] }), /해결 처리/)
})

test('approval fails closed for outstanding, unavailable, or unverified required issues', () => {
  const props = { title: task.title, phase: 'ready', decide: true, snapshot: { request: { ...request, attachment_id: null }, result } }
  const panel = remaining => render(ux.TaskReviewPanel, { ...props, remaining })
  assert.match(panel(2), /고칠 곳 2개 남음/)
  assert.match(panel(2), /disabled=""[^>]*>이 결과 승인/)
  assert.match(panel(undefined), /disabled=""[^>]*>이 결과 승인/)
  assert.doesNotMatch(panel(0), /disabled=""[^>]*>이 결과 승인/)
  assert.match(render(ux.TaskReviewPanel, { ...props, remaining: 0, snapshot: { request: { ...request, url: 'https://example.test/' }, result } }), /직접 열어 내용을 확인했어요[\s\S]*열리지 않아요/)
})

test('review highlights the requester and next action for each role', () => {
  const panel = memberId => render(ux.TaskReviewPanel, { title: task.title, phase: 'ready', decide: memberId === 'reviewer',
    snapshot: { request, result }, requester: '지우', reviewer: '서윤', collaborator: memberId === 'owner' })
  assert.match(panel('reviewer'), /지우님이 확인을 부탁했어요/)
  assert.match(panel('owner'), /서윤님이 확인 중/)
  assert.match(panel('other'), /의견 남기기/)
  assert.doesNotMatch(panel('other'), /이 파일 승인|수정 요청하기/)
})

test('one form previews the recipient and state and uses location without page for an image', () => {
  const form = content_type => render(ux.NewIssueForm, { events: [{ ...request, content_type }], head: request.id,
    owners: [{ id: 'owner', label: '지우' }], requester: '지우', draft: { target: request.id, sourceId: request.id,
      ownerId: 'owner', tracking: true, required: true, reason: '권한을 확인해 주세요.', page: '1', region: '' } })
  const img = form('image/png')
  assert.match(img, /지우님[\s\S]*수정 요청/)
  assert.match(img, /권한을 확인해 주세요/)
  assert.match(img, /위치/)
  assert.doesNotMatch(img, /활동 선택|name="page"/)
  assert.match(form('application/pdf'), /name="page"/)
})
