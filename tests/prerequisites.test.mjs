import assert from 'node:assert/strict'
import test from 'node:test'
import { build } from 'esbuild'
import { createRequire } from 'node:module'

const { outputFiles } = await build({ entryPoints: ['src/coordination/prerequisiteChanges.ts'],
  bundle: true, write: false, platform: 'node', format: 'cjs', jsx: 'automatic', external: ['react'] })
const mod = { exports: {} }
new Function('module', 'exports', 'require', outputFiles[0].text)(mod, mod.exports, createRequire(import.meta.url))
const { prerequisiteOptions, savePrerequisites } = mod.exports
const edge = (work_id, upstream_id) => ({ work_id, upstream_id })
const data = { people: [], works: ['w', 'first', 'next', 'later', 'other', 'new'].map(id => ({
  id, title: id, assignee_ids: [], state: id === 'first' || id === 'next' ? 'done' : 'planned', can_edit_dependencies: id === 'w',
})), dependencies: [edge('w', 'first'), edge('next', 'w'), edge('later', 'next')] }

test('exclude self and flag even indirect cycles through completed tasks, but keep completed predecessors', () => {
  const options = prerequisiteOptions(data, 'w', [])
  assert.deepEqual(options.filter(item => item.cycle).map(item => item.work.id), ['next', 'later'])
  assert.deepEqual(options.filter(item => item.checked).map(item => item.work.id), ['first'])
  assert.ok(!options.some(item => item.work.id === 'w'))
  assert.equal(prerequisiteOptions(data, undefined, []).length, data.works.length)
})

const add = id => ({ id, add: true })
const remove = id => ({ id, add: false })
test('rebase only touched edges and checkpoint serial writes before a failure', async t => {
  const writes = [], checkpoints = []
  let active = false
  t.mock.method(globalThis, 'fetch', async (url, { method }) => {
    if (method === 'GET') return Response.json({ data: { ...data, dependencies: [...data.dependencies, edge('w', 'other')] } })
    assert.ok(!active, 'writes must not overlap')
    active = true
    writes.push([method, url])
    await Promise.resolve()
    active = false
    return Response.json({ data: null }, { status: writes.length === 2 ? 503 : 200 })
  })
  await assert.rejects(savePrerequisites('p', 'w', [add('new'), remove('first'), remove('next')],
    remaining => checkpoints.push(remaining)))
  assert.deepEqual(writes, [['PUT', '/api/project/p/coordination/dependencies/w/new'],
    ['DELETE', '/api/project/p/coordination/dependencies/w/first']])
  assert.deepEqual(checkpoints.at(-1), [remove('first')])
})

test('stale permission, deleted selection and a new cycle stop all edge writes', async t => {
  let snapshot = data
  const writes = []
  t.mock.method(globalThis, 'fetch', async (url, { method }) => {
    if (method !== 'GET') writes.push(url)
    return Response.json({ data: snapshot })
  })
  const save = id => savePrerequisites('p', 'w', [remove('first'), add(id)], () => {})
  await assert.rejects(save('later'), /순환/)
  await assert.rejects(save('w'), /순환/)
  await assert.rejects(save('missing'), /삭제/)
  snapshot = { ...data, works: data.works.map(work => ({ ...work, can_edit_dependencies: false })) }
  await assert.rejects(save('new'), /권한/)
  assert.deepEqual(writes, [])
})

test('server-only cycles retain the previous blocker and tell the user how to recover', async t => {
  const writes = []
  t.mock.method(globalThis, 'fetch', async (url, { method }) => {
    if (method === 'GET') return Response.json({ data })
    writes.push(method)
    return Response.json({}, { status: 409 })
  })
  await assert.rejects(savePrerequisites('p', 'w', [remove('first'), add('new')], () => {}), /순환.*해제/)
  assert.deepEqual(writes, ['PUT'])
})
