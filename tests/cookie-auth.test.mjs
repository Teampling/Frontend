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
function loadClient() {
  const mod = { exports: {} }
  new Function('module', 'exports', 'require', outputFiles[0].text)(mod, mod.exports, createRequire(import.meta.url))
  return mod.exports
}
const client = loadClient()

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
  const calls = mockFetch(() => ok({ id: 'a' }))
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

test('a different account from the shared cookie is never published or used to replay a mutation', async () => {
  client.replaceSession({ access_token: 'account-a' })
  const calls = mockFetch(call => {
    const first = call.headers.get('Authorization') === 'Bearer account-a'
    if (call.url === '/api/members/me') return ok({ id: first ? 'a' : 'b' })
    if (call.url === '/api/members/reissue') return ok({ access_token: 'account-b' })
    return first ? unauthorized() : ok({ saved: true })
  })
  await client.apiRequest('/members/me')
  const seen = []
  const unsubscribe = client.subscribeSession(() => seen.push(client.sessionTokens()?.access_token))
  try {
    await assert.rejects(client.apiRequest('/project', { method: 'POST' }), { status: 401 })
    assert.equal(calls.filter(call => call.url === '/api/project').length, 1)
    assert.equal(seen.includes('account-b'), false)
    assert.equal(client.sessionTokens(), null)
  } finally { unsubscribe() }
})

test('a later peer login vetoes withdrawal even before the storage event reaches the deleting tab', async () => {
  const previous = globalThis.localStorage
  const shared = new Map(), writes = []
  globalThis.localStorage = {
    getItem: key => shared.get(key) ?? null,
    setItem(key, value) { shared.set(key, value); writes.push([key, value]) },
    removeItem: key => shared.delete(key),
  }
  try {
    const a = loadClient(), b = loadClient()
    const reading = Promise.withResolvers(), body = Promise.withResolvers()
    const calls = mockFetch(call => {
      if (call.url === '/api/members/me') return ok({ id: 'first-member' })
      if (call.method === 'DELETE') return { ok: true, status: 200, json() { reading.resolve(); return body.promise } }
      if (call.url === '/api/members/login') return ok({ access_token: 'new-access', refresh_token: 'cookie-only' })
      if (call.url === '/api/members/logout') return new Response(null, { status: 204 })
      return unauthorized()
    })
    a.replaceSession({ access_token: 'old-access' })
    await a.apiRequest('/members/me')
    const pending = a.withWithdrawal('first-member', () => a.apiRequest('/members/first-member', { method: 'DELETE' }), () => void a.endSession())
    await reading.promise
    await assert.rejects(a.apiRequest('/notifications/count/unread'), { status: 401 })
    assert.equal(calls.at(-1).url, '/api/members/reissue')
    assert.ok(a.sessionTokens())
    const tokens = await b.apiRequest('/members/login', { method: 'POST' })
    b.replaceSession({ access_token: tokens.access_token })
    body.resolve({ data: null })
    await assert.rejects(pending, { status: 401 })
    assert.equal(a.sessionTokens(), null)
    assert.equal(b.sessionTokens()?.access_token, 'new-access')
    assert.equal(calls.some(call => call.url.endsWith('/logout')), false)
    assert.equal(a.logoutPending() || b.logoutPending(), false)
    assert.equal(writes.length, 1)
    assert.equal(writes[0][0], 'teampling-login-change')
    assert.match(writes[0][1], /^[a-f0-9-]{36}$/)
  } finally { globalThis.localStorage = previous }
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
    if (call.url === '/api/members/me') return ok({ id: 'a' })
    if (call.headers.get('Authorization') === 'Bearer old') return unauthorized()
    assert.equal(call.headers.get('Authorization'), 'Bearer fresh')
    return ok({ path: call.url })
  })
  await client.apiRequest('/members/me')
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
  const calls = mockFetch(call => call.url === '/api/members/me' ? ok({ id: 'a' }) : unauthorized())
  await client.apiRequest('/members/me')
  await assert.rejects(() => client.apiRequest('/project'))
  assert.equal(calls.at(-1).url, '/api/members/reissue')
  assert.equal(client.sessionTokens(), null)
})

test('logout failures never trigger cookie renewal, and a retry clears the cookie', async () => {
  client.replaceSession({ access_token: 'active' })
  const calls = mockFetch((_, history) => history.length === 1 ? unauthorized() : new Response(null, { status: 204 }))
  await assert.rejects(client.endSession(), { status: 401 })
  assert.equal(client.sessionTokens(), null)
  await client.endSession()
  assert.deepEqual(calls.map(c => [c.method, c.url, c.credentials]), Array(2).fill(['POST', '/api/members/logout', 'include']))
})

test('only 204 confirms logout, not a 200 HTML fallback or a 202 JSON response', async () => {
  const tab = loadClient()
  tab.replaceSession({ access_token: 'active' })
  const responses = [
    new Response('<html>app</html>', { status: 200, headers: { 'Content-Type': 'text/html' } }),
    Response.json({ accepted: true }, { status: 202 }),
    new Response(null, { status: 204 }),
  ]
  const calls = mockFetch(() => responses.shift())
  for (const status of [200, 202]) {
    await assert.rejects(tab.endSession(), { status, code: 'INVALID_RESPONSE' })
    assert.equal(tab.logoutPending(), true)
    assert.equal(tab.sessionTokens(), null)
    assert.equal(await tab.restoreSession(), null)
  }
  await tab.endSession()
  assert.equal(tab.logoutPending(), false)
  assert.deepEqual(calls.map(c => [c.method, c.url]), Array(3).fill(['POST', '/api/members/logout']))
})

test('a failed logout survives a reload when localStorage is full but readable', async () => {
  const previous = [globalThis.localStorage, globalThis.sessionStorage]
  const saved = new Map()
  globalThis.localStorage = { getItem: () => null, setItem() { throw Error('quota') }, removeItem() {} }
  globalThis.sessionStorage = { getItem: key => saved.get(key), setItem: (k, v) => saved.set(k, v), removeItem: k => saved.delete(k) }
  try {
    client.replaceSession({ access_token: 'active' })
    const calls = mockFetch(call => call.url.endsWith('/logout') ? new Response(null, { status: 503 }) : ok({ access_token: 'restored' }))
    await assert.rejects(client.endSession())
    assert.equal(await client.restoreSession(), null)
    assert.equal(calls.length, 1)
    assert.deepEqual([...saved.values()], ['1'])
    mockFetch(() => new Response(null, { status: 204 }))
    await client.endSession()
    assert.equal(saved.size, 0)
  } finally {
    globalThis.localStorage = previous[0]
    globalThis.sessionStorage = previous[1]
  }
})

for (const reload of [false, true]) {
  test(`failed logout blocks ${reload ? 'full reload' : 'remount without history'} when both stores are full`, async () => {
    const previous = [globalThis.localStorage, globalThis.sessionStorage]
    const full = { getItem: () => null, setItem() { throw new DOMException('full', 'QuotaExceededError') }, removeItem() {} }
    globalThis.localStorage = globalThis.sessionStorage = full
    if (reload) globalThis.history = { state: { route: 'tasks' }, replaceState(state) { this.state = state } }
    try {
      const tab = loadClient()
      tab.replaceSession({ access_token: 'active' })
      const calls = mockFetch(call => call.url.endsWith('/logout') ? new Response(null, { status: 503 }) : ok({ access_token: 'restored' }))
      await assert.rejects(tab.endSession(), { status: 503 })
      const mounted = reload ? loadClient() : tab
      assert.equal(await mounted.restoreSession(), null)
      assert.equal(mounted.logoutPending(), true)
      assert.equal(calls.length, 1)
      if (reload) assert.deepEqual(history.state, { route: 'tasks', [tab.logoutKey]: '1' })
      mockFetch(() => new Response(null, { status: 204 }))
      await mounted.endSession()
      assert.equal(mounted.logoutPending(), false)
      if (reload) assert.deepEqual(history.state, { route: 'tasks' })
    } finally {
      ;[globalThis.localStorage, globalThis.sessionStorage] = previous
      if (reload) delete globalThis.history
    }
  })
}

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
