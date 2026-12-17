import assert from 'node:assert/strict'
import test from 'node:test'
import { build } from 'esbuild'

const { outputFiles } = await build({
  entryPoints: ['src/revisions/revisionEvents.ts'], bundle: true, write: false, format: 'esm',
})
const { compareEvents, safeRevisionUrl, hasOpenRevisions, statuses, responseEvents, eventLabel } = await import(
  'data:text/javascript;base64,' + Buffer.from(outputFiles[0].text).toString('base64')
)

test('comparison links allow only credential-free HTTP URLs', () => {
  assert.equal(safeRevisionUrl('https://example.test/design'), 'https://example.test/design')
  for (const url of ['javascript:alert(1)', 'data:text/html,hi', '//example.test', 'https://a:b@example.test', 'https:\\example.test'])
    assert.equal(safeRevisionUrl(url), undefined)
})

test('response choices include only later material by the issue owner', () => {
  const base = { created_at: '2026-12-15T10:00:00.123001Z', body: '', actor_id: 'owner' }
  const source = { ...base, id: '9', kind: 'request' }
  const current = { ...base, id: '1', kind: 'result', created_at: '2026-12-15T10:00:00.123002Z' }
  assert.ok(compareEvents(source, current) < 0)
  assert.deepEqual(responseEvents([current, { ...current, id: '2', kind: 'comment' },
    { ...current, id: '3', actor_id: 'peer' }, source], source, 'owner'), [current])
})

test('responses awaiting confirmation count as unresolved', () => {
  assert.equal(hasOpenRevisions([{ status: statuses.responded }]), true)
  assert.equal(hasOpenRevisions([{ status: statuses.resolved }]), false)
})

test('revision updates send the displayed revision and scope the issue to its work', async t => {
  const { outputFiles } = await build({
    entryPoints: ['src/revisions/api.ts'], bundle: true, write: false, format: 'esm',
  })
  const { revisionApi } = await import('data:text/javascript;base64,' + Buffer.from(outputFiles[0].text).toString('base64'))
  const fetch = t.mock.method(globalThis, 'fetch', async () => Response.json({ data: { status: 'responded' } }))
  const payload = { action: 'respond', revision: 3, response_event_id: 'event', response_page: 2, changed_location: '상단' }
  const saved = await revisionApi('project', 'work').update('issue', payload)
  const [url, init] = fetch.mock.calls[0].arguments
  assert.equal(url, '/api/project/project/work/work/revisions/issue')
  assert.equal(init.method, 'PATCH')
  assert.deepEqual(JSON.parse(init.body), payload)
  assert.equal(saved.status, 'responded')
})

test('event labels spell out the version, hide raw URLs and use Seoul time', () => {
  const event = {
    id: 'e', kind: 'result', actor_id: 'owner', version: 3, body: '', filename: null,
    url: 'https://files.example.test/very/long/path?token=secret',
    created_at: '2026-12-25T10:00:00Z',
  }
  const label = eventLabel(event)
  assert.match(label, /3번째 버전/)
  assert.match(label, /files\.example\.test/)
  assert.doesNotMatch(label, /secret|v3/)
  assert.match(label, /12월 25일 \(금\) 오후 7:00/)
})
