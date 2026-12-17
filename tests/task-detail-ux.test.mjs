import assert from 'node:assert/strict'
import { createRequire } from 'node:module'
import test from 'node:test'
import { build } from 'esbuild'
import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'

const { outputFiles } = await build({
  stdin: { contents: `
    export * from './src/revisions/revisionEvents'
    export * from './src/tasks/taskDetailFlow'
    export * from './src/tasks/taskReview'
    export * from './src/tasks/TaskActivity'
    export * from './src/tasks/TaskDetail'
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

test('history describes repeat requests without duplicating the current or old file controls', () => {
  const earlier = event(0, 'attachment', { ...image, attachment_id: 'old', filename: '이전표지.png' })
  const reply = event(4, 'comment', { body: '댓글은 이력에 섞이지 않아요' })
  const repeated = event(5, 'request', { ...request, id: '5', created_at: '2026-12-15T01:00:00Z' })
  const html = render(ux.ChangeHistory, { project, task, events: [earlier, upload, result, request, reply, repeated], currentAttachment: 'a' })
  assert.match(html, /다시 검토 요청/)
  assert.match(html, /이전표지\.png/)
  assert.doesNotMatch(html, /댓글은 이력에 섞이지 않아요|<img|출력 중/)
  assert.equal((html.match(/다운로드/g) ?? []).length, 1)
})

test('dependency links name the unfinished prerequisite and its actual assignee', () => {
  const works = [{ id: 'w', title: '표지', state: 'doing' },
    { id: 'before', title: '캡션 정리', state: 'doing', assignee_ids: ['owner'] },
    { id: 'done', title: '이미 완료', state: 'done' }, { id: 'after', title: '인쇄', state: 'planned' }]
  const data = { works, people: [{ id: 'owner', name: '지우' }], dependencies: [{ work_id: 'w', upstream_id: 'before' },
    { work_id: 'w', upstream_id: 'done' }, { work_id: 'after', upstream_id: 'w' }] }
  const html = render(ux.TaskDependencies, { data, project, taskId: 'w' })
  assert.match(html, /표지 전에 끝낼 일:[\s\S]*#project\/p\/work\/before[\s\S]*캡션 정리[\s\S]*지우/)
  assert.match(html, /#project\/p\/work\/after[\s\S]*인쇄/)
  assert.match(html, /href="#project\/p\/work\/done">이미 완료<\/a> · 완료/)
  assert.doesNotMatch(html.split('연결된 완료 기록')[0], /이미 완료/)
  const completed = render(ux.TaskDependencies, { data, project, taskId: 'w', completed: true })
  assert.match(completed, /href="#project\/p\/work\/before">캡션 정리<\/a> · 미완료/)
  assert.doesNotMatch(completed, /전에 끝낼 일:/)
})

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

test('current result keeps the request’s pinned version, file and URL after approval', () => {
  const original = { ...result, url: 'https://old.example.test/' }
  const pinned = { ...request, url: 'https://reviewed.example.test/' }
  const approved = event(4, 'approve', { version: 1, reviewer_id: 'reviewer' })
  const current = ux.currentResult([upload, original, pinned, approved, event(5, 'comment')])
  assert.equal(current.link, pinned.url)
  assert.equal(current.version, 1)
  assert.equal(current.file.attachment_id, image.attachment_id)
  assert.equal(current.result.body, original.body)
})

test('link-only approved requests remain current until newer result material replaces them', () => {
  const pinned = event(3, 'request', { url: 'https://reviewed.example.test/', reviewer_id: 'reviewer' })
  const approved = event(4, 'approve', { reviewer_id: 'reviewer' })
  assert.equal(ux.currentResult([pinned, approved, event(5, 'comment')]).link, pinned.url)
  const replacement = event(6, 'result', { version: 1, url: 'https://replacement.example.test/' })
  assert.equal(ux.currentResult([pinned, approved, replacement]).link, replacement.url)
  const replacementFile = event(7, 'attachment', image)
  const withNewFile = ux.currentResult([pinned, approved, replacementFile])
  assert.equal(withNewFile.link, undefined)
  assert.equal(withNewFile.file.attachment_id, image.attachment_id)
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
  assert.match(render(ux.RevisionPanel, { ...props, issues: [issue] }), /담당 바꾸기/)
  assert.doesNotMatch(render(ux.RevisionPanel, { ...props, memberId: 'owner', issues: [issue] }), /담당 바꾸기/)
  assert.match(render(ux.RevisionPanel, { ...props, issues: [{ ...issue, status: 'responded' }] }), /해결 처리/)
})

test('only a required fix tied to the current approval can be reopened by its reviewer', () => {
  const issue = { id: 'issue', owner_id: 'owner', reviewer_id: 'reviewer', required: true, status: 'resolved',
    revision: 2, source: request, region: '하단', requested_change: '여백 정리' }
  const props = { project, task: { ...task, review_status: 'approved' }, workId: 'w', issues: [issue], memberId: 'reviewer' }
  const resolved = event(4, 'revision_resolved', { body: `issue 2 ${request.id}` })
  assert.doesNotMatch(render(ux.RevisionPanel, { ...props, events: [request] }), />다시 열기</)
  assert.match(render(ux.RevisionPanel, { ...props, events: [request, resolved] }), />다시 열기</)
  const history = render(ux.ChangeHistory, { project, task, events: [request, resolved] })
  assert.match(history, /수정 요청을 해결했어요/)
  assert.doesNotMatch(history, /issue 2/)
})

test('approval fails closed for outstanding, unavailable, or unverified required issues', () => {
  const props = { title: task.title, phase: 'ready', decide: true, snapshot: { request: { ...request, attachment_id: null }, result } }
  const panel = remaining => render(ux.TaskReviewPanel, { ...props, remaining })
  assert.match(panel(2), /수정 요청 2개 남음/)
  assert.match(panel(2), /disabled=""[^>]*>이 결과 승인/)
  assert.match(panel(undefined), /disabled=""[^>]*>이 결과 승인/)
  assert.doesNotMatch(panel(0), /disabled=""[^>]*>이 결과 승인/)
  assert.match(render(ux.TaskReviewPanel, { ...props, remaining: 0, snapshot: { request: { ...request, url: 'https://example.test/' }, result } }), /직접 열어 내용을 확인했어요[\s\S]*열리지 않아요/)
})

test('review highlights the requester and next action for each role', () => {
  const panel = memberId => render(ux.TaskReviewPanel, { title: task.title, phase: 'ready', decide: memberId === 'reviewer',
    snapshot: { request, result }, requester: '지우', reviewer: '서윤', collaborator: memberId === 'owner' })
  assert.match(panel('reviewer'), /지우님이 검토를 부탁했어요/)
  assert.match(panel('owner'), /서윤님이 검토 중/)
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

test('task detail has four labeled tab controls and a right-hand summary rather than stacked disclosures', () => {
  const html = render(ux.TaskActivity, { project, task, memberId: 'owner' })
  assert.equal((html.match(/role="tab"/g) ?? []).length, 4)
  assert.equal((html.match(/role="tabpanel"/g) ?? []).length, 4)
  assert.match(html, /role="tablist"[^>]*aria-label="할 일 상세 탭"/)
  assert.match(html, /aria-label="할 일 요약"/)
  assert.doesNotMatch(html, /<details/)
})

test('next action follows loaded role and workflow, not just the work state', () => {
  const pick = overrides => ux.nextTaskAction({ ready: true, complete: false, collaborator: true,
    waiting: false, decide: false, approved: false, remaining: 0, openRequired: 0,
    ownRequired: false, canResolve: false, hasMaterial: false, hasReviewer: true, ...overrides })
  assert.equal(pick({}), 'publish')
  assert.equal(pick({ hasMaterial: true }), 'request')
  assert.equal(pick({ hasMaterial: true, hasReviewer: false }), undefined)
  assert.equal(pick({ waiting: true, decide: true, collaborator: false }), 'decide')
  assert.equal(pick({ waiting: true }), undefined)
  assert.equal(pick({ openRequired: 1, ownRequired: true, hasMaterial: true }), 'revision')
  assert.equal(pick({ openRequired: 1, ownRequired: false, hasMaterial: true }), undefined)
  assert.equal(pick({ canResolve: true, collaborator: false, remaining: 1 }), 'resolve')
  assert.equal(pick({ remaining: 1, openRequired: 0, hasMaterial: true }), 'request')
  assert.equal(pick({ approved: true, remaining: 0 }), 'complete')
  assert.equal(pick({ approved: true, remaining: undefined }), undefined)
  assert.equal(pick({ ready: false }), undefined)
  assert.equal(pick({ complete: true }), undefined)
  assert.equal(pick({ collaborator: false }), undefined)
})

test('badge counts do not count one attached file once again when a reviewer is requested', () => {
  const comments = [event(4, 'comment')]
  assert.deepEqual(ux.detailCounts([upload, result, request, ...comments], [{ required: false }]), { material: 2, review: 2, comments: 1 })
  assert.deepEqual(ux.detailCounts([event(1, 'request', { url: 'https://example.test' }), event(2, 'request', { url: 'https://example.test' })], []), { material: 1, review: 1, comments: 0 })
})

test('the assigned member gets the three inline correction steps without losing optional feedback', () => {
  const required = { id: 'need', required: true, status: 'open', owner_id: 'owner', reviewer_id: 'reviewer', revision: 1,
    page: 1, region: '아래', requested_change: '꼭 고쳐 주세요', source: upload }
  const feedback = { ...required, id: 'idea', required: false, requested_change: '참고만 해 주세요' }
  const html = render(ux.RevisionPanel, { project, task, workId: 'w', memberId: 'owner', events: [upload, result], issues: [required, feedback],
    flowId: required.id, upload: createElement('button', null, '수정본 선택') })
  assert.match(html, /1\. 수정본 파일 올리기[\s\S]*수정본 선택[\s\S]*2\. 변경 위치·내용 적고 연결[\s\S]*변경 위치 및 내용[\s\S]*3\. 다시 검토 요청/)
  assert.match(html, /aria-label="선택 수정 요청"[\s\S]*선택 수정 요청은 승인이나 제출을 막지 않아요[\s\S]*참고만 해 주세요/)
  assert.doesNotMatch(html, /<details/)
})