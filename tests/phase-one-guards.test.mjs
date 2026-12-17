import assert from 'node:assert/strict'
import { createRequire } from 'node:module'
import test from 'node:test'
import { build } from 'esbuild'

const { outputFiles } = await build({
  stdin: { contents: `
    export * from './src/tasks/taskReview'
    export * from './src/tasks/taskAttachments'
    export * from './src/revisions/revisionEvents'
    export * from './src/submission/rules'
    export * from './src/submission/freshness'
    export * from './src/projects/shareMessage'
  `, resolveDir: process.cwd() },
  platform: 'node', bundle: true, write: false, format: 'cjs',
})
const mod = { exports: {} }
new Function('module', 'exports', 'require', outputFiles[0].text)(mod, mod.exports, createRequire(import.meta.url))
const ux = mod.exports

test('sending one draft clears only that mode after switching purposes', () => {
  let drafts = ux.emptyActivityDrafts()
  drafts = ux.updateActivityDraft(drafts, 'comment', { body: 'private comment' })
  drafts = ux.updateActivityDraft(drafts, 'result', { body: 'result', url: 'https://result.test' })
  assert.deepEqual(drafts.request, { body: '', url: '', reviewer: '' })
  drafts = ux.updateActivityDraft(drafts, 'request', { body: 'review this', reviewer: 'r' })
  drafts = ux.clearActivityDraft(drafts, 'request')
  assert.equal(drafts.comment.body, 'private comment')
  assert.equal(drafts.result.url, 'https://result.test')
  assert.equal(drafts.request.reviewer, '')
})

test('late success clears the submitted draft only if it is still the same revision', () => {
  const store = ux.createActivityDraftStore()
  store.edit('task', 'comment', { body: 'same' })
  const original = store.get('task').drafts.comment
  const operation = store.begin('task', 'comment', original)
  assert.ok(operation)
  assert.equal(store.begin('task', 'comment', original), undefined)
  store.edit('task', 'comment', { body: 'different' })
  store.edit('task', 'comment', { body: 'same' })
  store.finish(operation, true)
  assert.equal(store.get('task').drafts.comment.body, 'same')
  assert.equal(store.begin('task', 'comment', original), undefined)
  const current = store.begin('task', 'comment', store.get('task').drafts.comment)
  assert.ok(current)
  store.finish(current, true)
  assert.equal(store.get('task').drafts.comment.body, '')
})

test('choosing and canceling a file are local; only explicit confirmation publishes', async () => {
  const file = { name: 'writeup.pdf', type: 'application/pdf', size: 42 }
  const sent = []
  const publish = async selected => { sent.push(selected); return true }
  const draft = ux.stageAttachment(file)
  assert.deepEqual(sent, [])
  assert.equal(await ux.publishAttachmentDraft(undefined, publish), false)
  assert.deepEqual(sent, [])
  assert.equal(await ux.publishAttachmentDraft(draft.file, publish), true)
  assert.deepEqual(sent, [file])
  assert.equal(ux.stageAttachment({ ...file, name: 'sample.pptx' }).file, undefined)
})

test('review request requires linked responses for open required issues, not optional ones', () => {
  assert.equal(ux.awaitingRequiredResponse([
    { required: false, status: 'open' }, { required: true, status: 'responded' }, { required: true, status: 'resolved' },
  ]), 0)
  assert.equal(ux.awaitingRequiredResponse([{ required: true, status: 'open' }, { status: 'open' }]), 2)
})

test('review request pins separate material event IDs, using the server event order', () => {
  const at = '2026-12-15T05:00:00.000001Z'
  assert.deepEqual(ux.expectedMaterial([
    { id: 'z', kind: 'request', created_at: '2026-12-16T00:00:00Z' },
    { id: 'a', kind: 'result', created_at: '2026-12-15T05:00:00.000002Z' },
    { id: 'b', kind: 'result', created_at: at },
    { id: 'c', kind: 'attachment', created_at: at, attachment_id: 'file-1' },
    { id: 'd', kind: 'attachment', created_at: at, attachment_id: 'file-2' },
  ]), { result_event_id: 'a', attachment_event_id: 'd' })
  assert.deepEqual(ux.expectedMaterial([]), { result_event_id: null, attachment_event_id: null })
})

test('ZIP and report must still be allowed on the exact displayed submission snapshot', () => {
  const before = { snapshot: 'seen', can_download: true, can_report: true, ready: true }
  assert.equal(ux.sameSubmissionAction(before, { ...before }, 'can_download'), true)
  assert.equal(ux.sameSubmissionAction(before, { ...before, snapshot: 'changed' }, 'can_report'), false)
  assert.equal(ux.sameSubmissionAction(before, { ...before, can_download: false }, 'can_download'), false)
  assert.equal(ux.sameSubmissionAction(before, { ...before, ready: false }, 'can_report'), false)
})

test('a changed confirmation token or personal confirmation is never submitted as a toggle', () => {
  const before = { id: 'a', token: 'seen', can_confirm: true, confirmed_by_me: false }
  assert.deepEqual(ux.freshConfirmation([before], before), before)
  assert.equal(ux.freshConfirmation([{ ...before, token: 'different' }], before), undefined)
  assert.equal(ux.freshConfirmation([{ ...before, confirmed_by_me: true }], before), undefined)
})

test('copy is stopped when the selected work changes even if the hand-edited text did not', () => {
  const now = new Date('2026-12-15T05:00Z')
  const work = { id: 'a', title: '표지', assignee_ids: ['me'], status: '진행 중', due: '2026-12-15' }
  const before = { tasks: [{ ...work, review_status: 'changes' }], dependencies: [] }
  const after = { ...before, tasks: [{ ...work, review_status: 'requested', reviewer_id: 'r' }] }
  const selection = { mode: 'today', ids: ['a'], names: [], includeProject: false, draft: '  실제로 보낼 글\n' }
  const changed = ux.shareCopyPreview(before, after, now, now, selection)
  assert.equal(changed.text, selection.draft)
  assert.match(changed.changes.join('\n'), /수정.*다시 검토[\s\S]*검토자/)
  assert.deepEqual(ux.shareCopyPreview(after, after, now, now, selection).changes, [])
})

test('share notices same-state work edits at database timestamp precision', () => {
  const now = new Date('2026-12-15T05:00Z')
  const work = { id: 'a', title: '표지', assignee_ids: ['me'], status: '진행 중', due: '2026-12-15',
    review_status: 'requested', reviewer_id: 'r', updated_at: '2026-12-15T04:00:00.000001Z' }
  const before = { tasks: [work], dependencies: [] }
  const after = { ...before, tasks: [{ ...work, updated_at: '2026-12-15T04:00:00.000002Z' }] }
  const selection = { mode: 'today', ids: ['a'], names: [], includeProject: false, draft: '직접 고친 글' }
  assert.notEqual(ux.shareCopyPreview(before, after, now, now, selection).changes.length, 0)
})

test('visible freshness reacts to activity and return, polls once per tick, and tears down', () => {
  const browser = new EventTarget()
  const doc = Object.assign(new EventTarget(), { visibilityState: 'visible' })
  let tick
  let stopped = false
  Object.assign(browser, { setInterval: action => { tick = action; return 7 }, clearInterval: id => { stopped = id === 7 } })
  let reads = 0
  const stop = ux.observeVisibleRefresh(() => reads++, browser, doc)
  browser.dispatchEvent(new Event('teampling:activity'))
  browser.dispatchEvent(new Event('focus'))
  tick()
  assert.equal(reads, 3)
  doc.visibilityState = 'hidden'
  tick()
  browser.dispatchEvent(new Event('teampling:activity'))
  assert.equal(reads, 3)
  doc.visibilityState = 'visible'
  doc.dispatchEvent(new Event('visibilitychange'))
  assert.equal(reads, 4)
  stop()
  browser.dispatchEvent(new Event('teampling:activity'))
  doc.dispatchEvent(new Event('visibilitychange'))
  assert.equal(reads, 4)
  assert.equal(stopped, true)
})
