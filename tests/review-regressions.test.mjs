import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import test from 'node:test'

const source = file => readFileSync(new URL('../src/' + file, import.meta.url), 'utf8')

test('submission clears denied snapshots and the associated editor before reconciling projects', () => {
  assert.match(source('submission/SubmissionPage.tsx'),
    /isAccessFailure\(cause\)[\s\S]*?setStatus\(null\)[\s\S]*?setEditor\(null\)[\s\S]*?await reload\(\)/)
})

test('coordination clears denied snapshots on manual and post-save reads', () => {
  const page = source('coordination/CoordinationPage.tsx')
  assert.match(page, /isProjectAccessDenied\(reason\)[\s\S]*?setData\(undefined\)[\s\S]*?await reload\(\)/)
  assert.match(page, /coordinationApi\(projectId, '', 'GET', undefined, request\.signal\)[\s\S]*?if \(!request\.signal\.aborted\) return handleReadError\(reason\)/)
  assert.match(page, /const next = await coordinationApi\(projectId, '', 'GET', undefined, signal\)[\s\S]*?handleReadError\(reason/)
})

test('request and contribution controls are disabled while saving', () => {
  const requests = source('coordination/WorkCoordination.tsx').split('function RequestComposer')[1].split('export function Requests')[0]
  const contribution = source('coordination/Portfolio.tsx').split('function OfflineReview')[0]
  for (const [form, count] of [[requests, 5], [contribution, 3]]) {
    const controls = form.match(/<(?:input|select|textarea)\b[^>]*>/g)
    assert.equal(controls.length, count)
    for (const control of controls) assert.match(control, /disabled=\{saving\}/)
  }
})

test('submission report cannot be edited while its save is pending', () => {
  assert.match(source('submission/SubmissionPage.tsx'), /<textarea[^>]*disabled=\{busy\}[^>]*value=\{note\}/)
})

test('submission revalidates every denied action and keeps drafts on a permitted read', () => {
  const page = source('submission/SubmissionPage.tsx')
  assert.match(page, /await action\(signal\)[\s\S]*?catch \(cause\)[\s\S]*?if \(isAccessFailure\(cause\)\)[\s\S]*?await readStatus\(signal\)/)
  assert.match(page, /const next = await api\.read\(signal\)[\s\S]*?if \(signal\.aborted\) return false[\s\S]*?setStatus\(next\)[\s\S]*?if \(!next\.can_edit\) \{ setEditor\(null\); clearDraft\(\) \}/)
  assert.match(page, /next\.plan\?\.submitter_id !== memberId && next\.plan\?\.backup_id !== memberId\) setNote\(''\)/)
  for (const operation of ['save', 'confirm', 'report', 'zip']) {
    assert.match(page, new RegExp('await api\\.' + operation + '\\([^\\n]*signal\\)\\n +if \\(signal\\.aborted\\) return'))
  }
})

test('revision reads purge private notes and comparison data on unauthorized or denied access', () => {
  const activity = source('tasks/TaskActivity.tsx')
  assert.match(activity, /revisions\.list\(signal\)\.then\([\s\S]*?if \(signal\.aborted \|\| isAccessFailure\(cause\)\) throw cause/)
  assert.match(activity, /if \(!controller\.signal\.aborted\) failed\(cause\)/)
  assert.match(activity, /if \(isAccessFailure\(cause\)\) \{\s*setLatest\(undefined\)\s*setAccessDenied\(true\)/)
  assert.match(activity, /if \(accessDenied\) return <section[\s\S]*?<RevisionPanel/)
})

test('share copy refreshes the deadline clock and fallback selects the same preview', () => {
  const share = source('projects/ProgressShare.tsx')
  assert.match(share, /async function copy\(\) \{[\s\S]*?await readShare\(source, controller.signal\)[\s\S]*?const now = new Date\(\)[\s\S]*?shareCopyPreview\(snapshot, project, previewTime, now, selection\)[\s\S]*?if \(!checked \|\| checked\.changes\.length\) return[\s\S]*?clipboard\.writeText\(copied\)[\s\S]*?preview\.current\?\.value === copied[\s\S]*?preview\.current\.select\(\)/)
})

test('revision mutations replace an older read and wait for a fresh list with the same issue revision', () => {
  const activity = source('tasks/TaskActivity.tsx')
  assert.match(activity, /mutation\.current = true\s*reading\.current\?\.abort\(\)[\s\S]*?const next = await read\(controller.signal\)[\s\S]*?if \(controller\.signal\.aborted\) return false[\s\S]*?await update\(\(\) => operation\(next, controller.signal\),/)
  assert.match(activity, /item.id === issue.id && item.revision === change.revision[\s\S]*?throw new Error[\s\S]*?return revisions.update\(issue.id, change, signal\)/)
})
