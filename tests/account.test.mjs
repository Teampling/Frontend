import assert from 'node:assert/strict'
import { createRequire } from 'node:module'
import test from 'node:test'
import { build } from 'esbuild'

const { outputFiles } = await build({
  stdin: { contents: `export * from './src/api/account'; export * from './src/api/client'`, resolveDir: process.cwd() },
  bundle: true, write: false, format: 'cjs', platform: 'node',
})
const api = { exports: {} }
new Function('module', 'require', outputFiles[0].text)(api, createRequire(import.meta.url))
const { getSettings, putSettings, withdrawAccount, replaceSession, apiRequest, sessionTokens } = api.exports
const defaults = { hidden_categories: [], unread_only: false, version: 0 }
const ok = data => Response.json({ data })

test('invalid settings cannot seed an editor or be reported as a successful save', async () => {
  for (const data of [null, {}, { ...defaults, hidden_categories: ['future'] }, { ...defaults, unread_only: 1 },
    { ...defaults, version: -1 }, { ...defaults, version: 1.5 }]) {
    globalThis.fetch = async () => ok(data)
    await assert.rejects(getSettings(new AbortController().signal))
  }
  globalThis.fetch = async () => ok(defaults)
  await assert.rejects(putSettings(defaults), 'missing version increment')
})

test('settings request contains only the editable keys plus the expected version', async () => {
  let body
  globalThis.fetch = async (_, init) => {
    body = JSON.parse(init.body)
    return ok({ ...defaults, version: 1 })
  }
  await putSettings({ ...defaults, extra: 'ignored' })
  assert.deepEqual(body, defaults)
})

test('withdrawal only accepts a confirmed 200 with null data, never an empty or pending response', async () => {
  await signIn('test/member')
  const requests = []
  let response = ok(null)
  globalThis.fetch = async (path, init) => { requests.push([path, init.method, init.body]); return response }
  for (const id of ['', ' ', '.', '..']) await assert.rejects(withdrawAccount(id))
  await assert.rejects(withdrawAccount('other'), { status: 401 })
  assert.equal(requests.length, 0)
  for (response of [new Response(null, { status: 204 }), Response.json({ data: null }, { status: 202 }), ok({}), new Response('<html>')]) {
    await assert.rejects(withdrawAccount('test/member'))
  }
  response = ok(null)
  await withdrawAccount('test/member')
  assert.deepEqual(requests, Array(5).fill(['/api/members/test%2Fmember', 'DELETE', undefined]))
})

async function signIn(id) {
  replaceSession({ access_token: 'local-' + id })
  globalThis.fetch = async () => ok({ id })
  await apiRequest('/members/me')
}

async function startWithdrawal(profile) {
  await signIn('a')
  const deletion = Promise.withResolvers()
  const calls = []
  const pollPath = '/api/notifications/count/unread'
  globalThis.fetch = async path => {
    calls.push(path)
    if (path === '/api/members/a') return deletion.promise
    if (path === '/api/members/reissue' && profile) return ok({ access_token: 'renewed' })
    if (path === '/api/members/me') return profile()
    return Response.json({}, { status: 401 })
  }
  let confirmed = false
  const pending = withdrawAccount('a', () => { confirmed = true })
  const poll = assert.rejects(apiRequest(pollPath), { status: 401 }).then(() => {
    assert.ok(calls.includes('/api/members/reissue'))
  })
  return { pending, poll, release: deletion.resolve, confirmed: () => confirmed,
    polls: () => calls.filter(path => path === '/api' + pollPath).length }
}

test('failed withdrawal applies deferred expiry without reporting success or logging out peers', async () => {
  const attempt = await startWithdrawal()
  await attempt.poll
  assert.ok(sessionTokens(), 'wait for the deletion before automatic expiry')
  attempt.release(Response.json({}, { status: 503 }))
  await assert.rejects(attempt.pending, { status: 503 })
  assert.equal(attempt.confirmed(), false)
  assert.equal(sessionTokens(), null)
  assert.equal(api.exports.logoutPending(), false)
})

test('replacement after a rejected reissue is not logged out by a late successful DELETE', async () => {
  const attempt = await startWithdrawal()
  await attempt.poll
  assert.ok(sessionTokens())
  const replacement = { access_token: 'local-b' }
  replaceSession(replacement)
  attempt.release(ok(null))
  await assert.rejects(attempt.pending, { status: 401 })
  assert.equal(attempt.confirmed(), false)
  assert.equal(sessionTokens(), replacement)
})

test('a 401 on a verified same-member retry still permits confirmed withdrawal', async () => {
  const attempt = await startWithdrawal(() => ok({ id: 'a' }))
  await attempt.poll
  assert.equal(attempt.polls(), 2)
  assert.ok(sessionTokens())
  attempt.release(ok(null))
  await attempt.pending
  assert.equal(attempt.confirmed(), true)
  assert.equal(sessionTokens(), null)
})

for (const first of ['profile', 'DELETE']) {
  test(`a foreign cookie vetoes withdrawal when ${first} finishes first`, async () => {
    const checking = Promise.withResolvers()
    const profile = Promise.withResolvers()
    const attempt = await startWithdrawal(() => { checking.resolve(); return profile.promise })
    await checking.promise
    if (first === 'DELETE') {
      attempt.release(ok(null))
      await new Promise(resolve => setImmediate(resolve))
      assert.equal(attempt.confirmed(), false, 'must not start logout before pending identity verification')
    }
    profile.resolve(ok({ id: 'b' }))
    await attempt.poll
    assert.equal(sessionTokens(), null)
    assert.equal(attempt.polls(), 1)
    if (first === 'profile') attempt.release(ok(null))
    await assert.rejects(attempt.pending, { status: 401 })
    assert.equal(attempt.confirmed(), false)
  })
}

test('late decoded account responses cannot update or log out a replacement session', async () => {
  for (const [request, data] of [[() => getSettings(new AbortController().signal), defaults],
    [() => putSettings(defaults), { ...defaults, version: 1 }], [() => withdrawAccount('a'), null]]) {
    await signIn('a')
    globalThis.fetch = async () => ({ status: 200, ok: true, json: async () => {
      replaceSession({ access_token: 'local-b' })
      return { data }
    } })
    await assert.rejects(request(), { status: 401 })
  }
})
