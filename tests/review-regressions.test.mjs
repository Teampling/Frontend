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
  assert.match(page, /coordinationApi\(projectId, '', 'GET', undefined, controller.signal\)[\s\S]*?handleReadError\(reason\)/)
  assert.match(page, /const next = await coordinationApi\(projectId, '', 'GET', undefined, signal\)[\s\S]*?handleReadError\(reason/)
})

test('request and contribution controls are disabled while saving', () => {
  const requests = source('coordination/WorkCoordination.tsx').split('export function Requests')[1]
  const contribution = source('coordination/Portfolio.tsx').split('function OfflineReview')[0]
  for (const [form, count] of [[requests, 7], [contribution, 3]]) {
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
  assert.match(page, /const next = await api\.read\(signal\)[\s\S]*?if \(signal\.aborted\) return false[\s\S]*?setStatus\(next\)[\s\S]*?if \(!next\.can_edit\) setEditor\(null\)[\s\S]*?if \(!next\.can_report\) setNote\(''\)/)
  for (const operation of ['save', 'confirm', 'report', 'zip']) {
    assert.match(page, new RegExp('await api\\.' + operation + '\\([^\\n]*signal\\)\\n +if \\(signal\\.aborted\\) return'))
  }
})

test('revision reads purge private notes and comparison data on unauthorized or denied access', () => {
  const panel = source('revisions/RevisionPanel.tsx')
  assert.match(panel, /if \(!isCurrent\(\)\) return[\s\S]*?if \(isAccessFailure\(error\)\)[\s\S]*?setIssues\(undefined\)[\s\S]*?setExtraEvents\(\[\]\)/)
  assert.match(panel, /api\.list\(signal\)\.catch\(handleError\)/)
  assert.match(panel, /getActivity\(project\.id, task\.id, signal\)\.catch\(handleError\)/)
  assert.match(panel, /if \(signal\.aborted\) return false[\s\S]*?setIssues\(previous/)
})

test('share copy refreshes the deadline clock and fallback selects the same preview', () => {
  const share = source('projects/ProgressShare.tsx')
  assert.match(share, /async function copy\(\) \{[\s\S]*?const now = new Date\(\)[\s\S]*?const copied = progressText\(project, now, titles\)[\s\S]*?flushSync\(\(\) => setPreviewTime\(now\)\)[\s\S]*?clipboard\.writeText\(copied\)[\s\S]*?preview\.current\?\.value === copied[\s\S]*?preview\.current\.select\(\)/)
})

test('revision mutations wait for the currently active list read', () => {
  const panel = source('revisions/RevisionPanel.tsx')
  assert.match(panel, /const busy = saving \|\| refreshing/)
  assert.match(panel, /if \(working.current \|\| reading.current\) return false/)
  assert.match(panel, /if \(reading.current === controller\) \{\s*reading.current = null\s*setRefreshing\(false\)/)
})
