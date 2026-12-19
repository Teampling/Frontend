import assert from 'node:assert/strict'
import test from 'node:test'
import { build } from 'esbuild'
import { createRequire } from 'node:module'

// The bundle runs as CommonJS so each test can drive the real fetch and storage globals.
const storageCalls = []
const browserStorage = name => new Proxy({}, {
  get: (_, key) => (...args) => { storageCalls.push([name, String(key), args[0]]); return null },
  set: (_, key) => { storageCalls.push([name, 'set', String(key)]); return true },
})
globalThis.sessionStorage = browserStorage('sessionStorage')
globalThis.localStorage = browserStorage('localStorage')

const { outputFiles } = await build({ entryPoints: ['src/api/client.ts'], bundle: true, write: false, format: 'cjs', platform: 'node' })
const mod = { exports: {} }
new Function('module', 'exports', 'require', outputFiles[0].text)(mod, mod.exports, createRequire(import.meta.url))
const client = mod.exports

const ok = data => Response.json({ data })
const unauthorized = () => Response.json({ code: 'AUTH_401', message: 'expired' }, { status: 401 })

function mockFetch(handler) {
  const calls = []
  globalThis.fetch = async (url, init = {}) => {
    const call = { url, method: init.method ?? 'GET', headers: new Headers(init.headers), body: init.body, credentials: init.credentials }
    calls.push(call)
    return handler(call, calls)
  }
  return calls
}

test('every API request opts into cookies and no token ever reaches web storage', async () => {
  storageCalls.length = 0
  client.replaceSession({ access_token: 'memory-token' })
  const calls = mockFetch(() => ok({ ok: true }))
  await client.apiRequest('/members/me')
  assert.equal(calls.length, 1)
  assert.equal(calls[0].credentials, 'include')
  assert.equal(calls[0].headers.get('Authorization'), 'Bearer memory-token')

  client.replaceSession(null)
  client.replaceSession({ access_token: 'another' })
  assert.deepEqual(storageCalls, [])
  assert.equal(client.sessionTokens()?.access_token, 'another')
  assert.equal('refresh_token' in client.sessionTokens(), false)
})

test('a reload restores the session from the cookie alone and stays quiet without one', async () => {
  client.replaceSession(null)
  const calls = mockFetch(call => {
    assert.equal(call.url, '/api/members/reissue')
    assert.equal(call.method, 'POST')
    assert.equal(call.credentials, 'include')
    assert.equal(call.headers.get('Authorization'), null)
    assert.equal(call.body, undefined)
    return unauthorized()
  })
  assert.equal(await client.restoreSession(), null)
  assert.equal(calls.length, 1)
  assert.equal(client.sessionTokens(), null)

  mockFetch(call => {
    assert.equal(call.url, '/api/members/reissue')
    // A cookie-based reissue needs no refresh token in the request body.
    assert.equal(call.body, undefined)
    return ok({ access_token: 'restored', refresh_token: 'cookie-only' })
  })
  const restored = await client.restoreSession()
  assert.deepEqual(restored, { access_token: 'restored' })
  assert.deepEqual(client.sessionTokens(), { access_token: 'restored' })
  client.replaceSession(null)
})

test('an expired access token is renewed through the cookie, shared across concurrent 401s, and retried', async () => {
  client.replaceSession({ access_token: 'old' })
  let reissues = 0
  const calls = mockFetch(async call => {
    if (call.url === '/api/members/reissue') {
      reissues++
      assert.equal(call.credentials, 'include')
      assert.equal(call.method, 'POST')
      assert.equal(call.body, undefined)
      return ok({ access_token: 'fresh' })
    }
    if (call.headers.get('Authorization') === 'Bearer old') return unauthorized()
    assert.equal(call.headers.get('Authorization'), 'Bearer fresh')
    return ok({ path: call.url })
  })
  const [first, second] = await Promise.all([
    client.apiRequest('/project/1/work'),
    client.apiRequest('/project/1/members'),
  ])
  assert.deepEqual(first, { path: '/api/project/1/work' })
  assert.deepEqual(second, { path: '/api/project/1/members' })
  assert.equal(reissues, 1)
  assert.equal(calls.filter(call => call.url === '/api/members/reissue').length, 1)
  assert.equal(client.sessionTokens()?.access_token, 'fresh')
  assert.ok(calls.every(call => call.credentials === 'include'))
})

test('a rejected reissue clears the in-memory session', async () => {
  client.replaceSession({ access_token: 'stale' })
  mockFetch(call => call.url === '/api/members/reissue' ? unauthorized() : unauthorized())
  await assert.rejects(() => client.apiRequest('/members/me'))
  assert.equal(client.sessionTokens(), null)
})

test('logout tells the server to clear the HttpOnly cookie before dropping the memory token', async () => {
  client.replaceSession({ access_token: 'active' })
  const calls = mockFetch(call => {
    assert.equal(call.url, '/api/members/logout')
    assert.equal(call.method, 'POST')
    assert.equal(call.credentials, 'include')
    assert.equal(call.headers.get('Authorization'), 'Bearer active')
    assert.equal(client.sessionTokens()?.access_token, 'active')
    return new Response(null, { status: 204 })
  })
  // AuthProvider awaits apiRequest before replaceSession; mirror that order here.
  await client.apiRequest('/members/logout', { method: 'POST' }).catch(() => {})
  client.replaceSession(null)
  assert.equal(calls.length, 1)
  assert.equal(client.sessionTokens(), null)
})

test('login accepts an access-only response and keeps the refresh cookie out of JavaScript', async () => {
  client.replaceSession(null)
  const calls = mockFetch(call => {
    assert.equal(call.url, '/api/members/login')
    assert.equal(call.method, 'POST')
    assert.equal(call.credentials, 'include')
    return ok({ access_token: 'from-login' })
  })
  const tokens = await client.apiRequest('/members/login', { method: 'POST', body: new URLSearchParams({ username: 'a@b.c', password: 'x' }) })
  assert.equal(tokens.access_token, 'from-login')
  client.replaceSession({ access_token: tokens.access_token })
  assert.deepEqual(client.sessionTokens(), { access_token: 'from-login' })
  assert.equal(calls.length, 1)
})
