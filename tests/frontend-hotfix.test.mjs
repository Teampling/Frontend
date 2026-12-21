import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { createRequire } from 'node:module'
import test from 'node:test'
import { build } from 'esbuild'
import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'

const { outputFiles } = await build({
  stdin: { contents: `
    export { useResource } from './src/app/useResource'
    export { ChatDirectory } from './src/chat/RoomLists'
    export { useLiveSocket } from './src/chat/useLiveSocket'
    export { NotificationControl } from './src/notifications/NotificationControl'
    export { AppShell } from './src/app/AppShell'
    export { HomeDashboard } from './src/app/HomeDashboard'
    export { ProjectMembers } from './src/projects/ProjectMembers'
    export { ProjectSettings } from './src/projects/ProjectSettings'
    export { projectDeadlineLabel } from './src/projects/projectDeadline'
    export { ProjectRows } from './src/projects/ProjectList'
    export { TaskView } from './src/tasks/TaskView'
  `, resolveDir: process.cwd() },
  bundle: true, write: false, jsx: 'automatic', platform: 'node', format: 'cjs', packages: 'external',
  define: { 'import.meta.env': '{}' }, loader: { '.css': 'empty' },
  plugins: [{ name: 'hotfix-fixtures', setup(builder) {
    builder.onLoad({ filter: /\/(useResource|RoomLists|NotificationControl|useLiveSocket)\.tsx?$/ }, async ({ path }) => ({
      contents: (await readFile(path, 'utf8')).replace("from 'react'", "from 'test-hooks'").replaceAll("'../api/messaging'", "'test-messaging'").replace("'../shared/storage'", "'test-storage'"),
      loader: path.endsWith('.tsx') ? 'tsx' : 'ts',
    }))
    builder.onResolve({ filter: /^(test-hooks|.*AuthProvider|test-messaging|test-storage|\.\/useNotificationSettings)$/ }, ({ path }) =>
      ({ path, namespace: 'fixture' }))
    builder.onLoad({ filter: /.*/, namespace: 'fixture' }, ({ path }) => ({
      contents: path === 'test-hooks'
        ? 'export const { useState, useRef, useEffect, useLayoutEffect, useCallback, useMemo } = globalThis.hotfixHooks'
        : path === './useNotificationSettings'
        ? 'export const useNotificationSettings = () => ({ current: { hidden_categories: [], unread_only: false, version: 0 } })'
        : path === 'test-storage'
        ? 'import { useState } from "test-hooks"; export const useListState = (_, fallback) => useState(fallback); export const useStored = (_, fallback) => useState(fallback)'
        : path === 'test-messaging'
        ? 'export const { listRooms, countNotifications, listNotifications } = globalThis.hotfixMessaging; export const readNotifications = () => Promise.resolve()'
        : 'export const useAuth = () => ({ member: { id: "me" }, accessToken: "test" }); export const AuthProvider = () => null',
    }))
  } }],
})

const slots = []
let effects
let layoutEffects
let serverRendering = false
let cursor = 0
function slot(initial) {
  const index = cursor++
  if (!(index in slots)) slots[index] = initial()
  return slots[index]
}
globalThis.hotfixHooks = {
  useRef: current => slot(() => ({ current })),
  useState: value => {
    const state = slot(() => ({ value: typeof value === 'function' ? value() : value }))
    return [state.value, next => { state.value = typeof next === 'function' ? next(state.value) : next }]
  },
  useCallback: (callback, deps) => {
    const state = slot(() => ({}))
    if (!state.deps || !deps.every((value, index) => Object.is(value, state.deps[index]))) {
      state.callback = callback
      state.deps = deps
    }
    return state.callback
  },
  useMemo: calculate => calculate(),
  useLayoutEffect: (effect, deps) => {
    if (serverRendering) return
    const state = slot(() => ({}))
    if (state.deps && deps.every((value, index) => Object.is(value, state.deps[index]))) return
    const run = () => {
      state.cleanup?.()
      state.deps = deps
      state.cleanup = effect()
    }
    if (layoutEffects) layoutEffects.push(run)
    else run()
  },
  useEffect: (effect, deps) => {
    if (!effects) return
    const state = slot(() => ({}))
    if (state.deps && deps?.every((value, index) => Object.is(value, state.deps[index]))) return
    effects.push(() => {
      state.cleanup?.()
      state.deps = deps
      state.cleanup = effect()
    })
  },
}
const roomRequests = []
let notificationCountRequests = 0
globalThis.hotfixMessaging = {
  listRooms: (id, signal) => new Promise((resolve, reject) => roomRequests.push({ id, signal, resolve, reject })),
  countNotifications: async () => { notificationCountRequests++; return { count: 0 } },
  listNotifications: async () => ({ items: [{ notification_id: 'old-removal', event_type: 'project_member_removed',
    project_id: 'project', title: 'Previous removal', is_read: true }], size: 30, total: 1 }),
}
const module = { exports: {} }
new Function('require', 'module', outputFiles[0].text)(createRequire(import.meta.url), module)
const { useResource, ChatDirectory, NotificationControl, AppShell, HomeDashboard, ProjectMembers, ProjectSettings, ProjectRows, TaskView, useLiveSocket } = module.exports
delete globalThis.hotfixHooks
delete globalThis.hotfixMessaging

const me = { id: 'me', username: 'Member' }
const otherMember = { id: 'other', username: 'Other' }
const other = { id: 'kept', name: 'Kept', leader_id: 'other' }
const project = { id: 'project', name: 'Studio', leader_id: 'me', due: '2026-12-30',
  next_due: '2026-12-18', tasks: [], members: [], member_records: [me] }

test('removal evicts a cached card during refetch and ignores an older response', async () => {
  slots.length = 0
  const requests = []
  const load = (publish, signal) => new Promise((resolve, reject) => requests.push({ publish, signal, resolve, reject }))
  function render() {
    cursor = 0
    return useResource('projects', load)
  }
  const initial = render().refresh()
  requests[0].resolve([project, other])
  await initial
  const old = render().refresh()
  const afterRemoval = render().refresh(items => items.filter(item => item.id !== project.id))
  assert.deepEqual(render().data, [other])
  assert.equal(render().loading, true)
  assert.equal(requests[1].signal.aborted, true)
  requests[1].publish([project, other])
  requests[1].resolve([project, other])
  await old
  assert.deepEqual(render().data, [other])
  requests[2].reject(new Error('refresh failed'))
  await assert.rejects(afterRemoval)
  assert.deepEqual(render().data, [other])
  const retry = render().refresh()
  requests[3].resolve([other])
  await retry
  assert.deepEqual(render().data, [other])
})

test('evict hides a removed item before the server answers and drops a stale in-flight list', async () => {
  slots.length = 0
  const requests = []
  const load = (publish, signal) => new Promise((resolve, reject) => requests.push({ publish, signal, resolve, reject }))
  function render() {
    cursor = 0
    return useResource('team', load)
  }
  const initial = render().refresh()
  requests[0].resolve([me, otherMember])
  await initial

  const stale = render().refresh()
  render().evict('team', items => items.filter(item => item.id !== otherMember.id))
  assert.deepEqual(render().data, [me])
  assert.equal(requests[1].signal.aborted, true)
  requests[1].publish([me, otherMember])
  requests[1].resolve([me, otherMember])
  await stale
  assert.deepEqual(render().data, [me])

  const afterRemoval = render().refresh(items => items.filter(item => item.id !== otherMember.id), 'team')
  requests[2].resolve([me])
  await afterRemoval
  assert.deepEqual(render().data, [me])
})

test('member removal updates the originating project after navigation and survives a failed refresh', async () => {
  slots.length = 0
  const requests = []
  const loader = id => (publish, signal) => new Promise((resolve, reject) => requests.push({ id, publish, signal, resolve, reject }))
  const loadA = loader('a')
  const loadB = loader('b')
  function render(id) {
    cursor = 0
    return useResource(id, id === 'a' ? loadA : loadB)
  }
  const removeOther = items => items.filter(item => item.id !== otherMember.id)
  const projectA = render('a')
  const initial = projectA.refresh()
  requests[0].resolve([me, otherMember])
  await initial

  const projectB = render('b')
  const loadingB = projectB.refresh()
  const removalA = projectA.refresh(removeOther, 'a')
  assert.equal(requests[1].signal.aborted, false)
  assert.deepEqual(requests.map(request => request.id), ['a', 'b'])
  requests[1].resolve([otherMember])
  await Promise.all([loadingB, removalA])
  assert.deepEqual(render('b').data, [otherMember])
  assert.deepEqual(render('a').data, [me])

  const stale = render('a').refresh()
  const removalWhileActive = render('a').refresh(items => items.filter(item => item.id !== me.id), 'a')
  assert.equal(requests[2].signal.aborted, true)
  requests[2].publish([me, otherMember])
  requests[2].resolve([me, otherMember])
  await stale
  requests[3].reject(new Error('refresh failed'))
  await assert.rejects(removalWhileActive, /refresh failed/)
  assert.deepEqual(render('a').data, [])
})

globalThis.location = { hash: '#projects' }
function render(Component, props) {
  serverRendering = true
  try {
    return renderToStaticMarkup(createElement(Component, props))
  } finally {
    serverRendering = false
  }
}

test('project actions reflect leader and membership permissions', () => {
  const solo = render(ProjectMembers, { project })
  assert.doesNotMatch(solo, /프로젝트 나가기/)
  assert.match(solo, /href="#project\/project\/settings"/)
  assert.match(render(ProjectSettings, { project }), /class="form-delete">삭제 전 확인/)
  const team = { ...project, member_records: [me, otherMember] }
  assert.match(render(ProjectMembers, { project: team }), /팀원 제외/)
  assert.doesNotMatch(render(ProjectMembers, { project: team }), /프로젝트 나가기/)
  assert.match(render(ProjectSettings, { project: team }), /disabled="" aria-describedby="delete-hint"[^>]*>삭제 전 확인/)
  const asMember = { ...team, leader_id: otherMember.id }
  assert.match(render(ProjectMembers, { project: asMember }), /프로젝트 나가기/)
  assert.doesNotMatch(render(ProjectMembers, { project: asMember }), /팀원 제외/)
  assert.equal(render(ProjectSettings, { project: asMember }), '')
  assert.doesNotMatch(render(ProjectMembers, { project: { ...asMember, member_records: [otherMember] } }), /프로젝트 나가기/)
})

test('personal and project task lists render the same four column headers in order', () => {
  globalThis.sessionStorage = { getItem: key => key.endsWith('-view') ? '"list"' : null }
  const entries = [{ project, task: { id: 'task', title: 'Example task', status: '할 일', assignee_ids: ['me'] } }]
  for (const owner of [undefined, project]) {
    const html = render(TaskView, { entries, project: owner })
    const headers = [...html.matchAll(/role="columnheader"[^>]*>([^<]+)</g)].map(match => match[1])
    assert.deepEqual(headers, ['할 일', '마감', '담당자', '상태'])
    assert.match(html, /role="cell">.*Example task/s)
  }
})

test('empty review lane shows one message while other lanes retain their empty copy', () => {
  globalThis.sessionStorage = { getItem: () => null }
  const html = render(TaskView, { entries: [{ project, task: { id: 'active', title: '할 일', status: '진행 중' } }], project })
  const review = html.match(/data-board-status="검토 요청".*?<\/section>/s)[0]
  assert.match(review, /할 일 상세에서 검토 요청을 보내면 여기에 표시돼요/)
  assert.doesNotMatch(review, /할 일이 없어요/)
  assert.equal([...html.matchAll(/>할 일이 없어요\.</g)].length, 2)
})

test('project deadlines compare calendar days across Seoul midnight', t => {
  const midnight = Date.parse('2026-12-17T15:00:00Z')
  t.mock.timers.enable({ apis: ['Date'], now: midnight - 1 })
  const summary = { due: '2026-12-31', next_due: '2026-12-17T15:00:00Z' }
  assert.equal(module.exports.projectDeadlineLabel(summary), '할 일 마감 12월 18일 (금) · 내일 마감')
  t.mock.timers.tick(1)
  assert.equal(module.exports.projectDeadlineLabel(summary), '할 일 마감 12월 18일 (금) · 오늘 마감')
})

test('home and project cards both label the earliest task or project deadline as the next deadline', () => {
  for (const [Component, props] of [
    [ProjectRows, { projects: [project], limit: 1 }],
    [HomeDashboard, { projects: [project], mine: [], notices: [], memberId: 'me', today: '2026-12-14' }],
  ]) {
    assert.match(render(Component, props), /할 일 마감 12월 18일 \(금\)/)
    assert.match(render(Component, { ...props, projects: [{ ...project, next_due: null }] }), /프로젝트 종료 12월 30일/)
    assert.match(render(Component, { ...props, projects: [{ ...project, due: '2026-12-17' }] }), /프로젝트 종료 12월 17일/)
    assert.match(render(Component, { ...props, projects: [{ ...project, due: '', next_due: null }] }), /마감 없음/)
  }
})

test('project search advertises the OS shortcut on Mac, Windows, and Android', () => {
  const original = Object.getOwnPropertyDescriptor(globalThis, 'navigator')
  try {
    for (const [platform, userAgent, hint] of [
      ['MacIntel', 'Macintosh', 'Cmd+K'],
      ['Win32', 'Windows', 'Ctrl+K'],
      ['Linux armv8l', 'Android', 'Ctrl+K'],
    ]) {
      Object.defineProperty(globalThis, 'navigator', { configurable: true, value: { platform, userAgent } })
      assert.match(render(AppShell, { projects: [], route: 'home', name: 'Member' }),
        new RegExp('<kbd[^>]*>' + hint.replace('+', '\\+') + '</kbd>'))
    }
  } finally {
    if (original) Object.defineProperty(globalThis, 'navigator', original)
    else delete globalThis.navigator
  }
})

function renderWithEffects(Component, props, beforePassive = () => {}) {
  cursor = 0
  effects = []
  layoutEffects = []
  const element = Component(props)
  const commitLayout = layoutEffects
  const commitPassive = effects
  effects = undefined
  layoutEffects = undefined
  const html = renderToStaticMarkup(element)
  commitLayout.forEach(run => run())
  beforePassive()
  commitPassive.forEach(run => run())
  return html
}

test('a socket retired by a route change cannot invoke the new route callback before passive effects', t => {
  slots.length = 0
  const sockets = []
  const original = { window: globalThis.window, WebSocket: globalThis.WebSocket }
  globalThis.window = Object.assign(new EventTarget(), { clearTimeout() {}, setTimeout: () => 0 })
  globalThis.WebSocket = class {
    constructor() { sockets.push(this) }
    close() {}
  }
  globalThis.location.href = 'http://localhost/'
  t.after(() => {
    slots.forEach(state => state?.cleanup?.())
    Object.assign(globalThis, original)
    delete globalThis.location.href
  })
  const received = []
  const frame = { data: '{"type":"room_deleted"}' }
  function Socket({ path }) {
    useLiveSocket(path, 'token', () => received.push(path))
    return null
  }
  renderWithEffects(Socket, { path: '/a' })
  sockets[0].onmessage(frame)
  renderWithEffects(Socket, { path: '/b' }, () => sockets[0].onmessage(frame))
  sockets[1].onmessage(frame)
  assert.deepEqual(received, ['/a', '/b'])
})

test('subscription confirmation closes the socket startup gap; resume and reconnect do not replay history', async t => {
  slots.length = 0
  const sockets = []
  const timers = []
  const intervals = new Map()
  let intervalId = 0
  const document = new EventTarget()
  const window = Object.assign(new EventTarget(), {
    setTimeout: callback => timers.push(callback), clearTimeout() {},
    setInterval(callback) { intervals.set(++intervalId, callback); return intervalId },
    clearInterval(id) { intervals.delete(id) },
  })
  document.visibilityState = 'visible'
  const originals = new Map(['document', 'window', 'WebSocket'].map(key => [key, globalThis[key]]))
  Object.assign(globalThis, {
    document,
    window,
    WebSocket: class {
      constructor() { sockets.push(this) }
      close() {}
    },
  })
  globalThis.location.href = 'http://localhost/'
  t.after(() => {
    slots.forEach(state => state?.cleanup?.())
    for (const [key, value] of originals) {
      if (value === undefined) delete globalThis[key]
      else globalThis[key] = value
    }
    delete globalThis.location.href
  })
  const reconciliations = []
  const removals = []
  const props = { route: '#home', projects: [project],
    onProjectRemoved: async id => { removals.push(id) },
    onReconcileProjects: async () => { reconciliations.push('original') } }
  notificationCountRequests = 0
  renderWithEffects(NotificationControl, props)
  assert.equal(intervals.size, 1)
  sockets[0].onopen()
  assert.deepEqual(reconciliations, [])
  assert.equal(notificationCountRequests, 1)
  sockets[0].onmessage({ data: '{"type":"notification_subscription_ready"}' })
  assert.deepEqual(reconciliations, ['original'])
  assert.equal(notificationCountRequests, 2)
  for (const poll of intervals.values()) poll()
  assert.equal(notificationCountRequests, 3, 'the inbox catches up even without a WebSocket frame')

  const latest = { ...props, route: '#notifications', onReconcileProjects: async () => { reconciliations.push('latest') } }
  renderWithEffects(NotificationControl, latest)
  renderWithEffects(NotificationControl, latest)
  await new Promise(setImmediate)
  assert.match(renderWithEffects(NotificationControl, latest), /Previous removal/)
  assert.deepEqual(removals, [])
  assert.deepEqual(reconciliations, ['original'])

  document.visibilityState = 'hidden'
  document.dispatchEvent(new Event('visibilitychange'))
  assert.deepEqual(reconciliations, ['original'])
  document.visibilityState = 'visible'
  document.dispatchEvent(new Event('visibilitychange'))
  sockets[0].onclose({ code: 1006 })
  timers.shift()()
  sockets[1].onopen()
  sockets[0].onmessage({ data: '{"type":"notification_subscription_ready"}' })
  assert.deepEqual(reconciliations, ['original', 'latest'])
  sockets[1].onmessage({ data: '{"type":"notification_subscription_ready"}' })
  assert.deepEqual(reconciliations, ['original', 'latest', 'latest'])
  assert.deepEqual(removals, [])
  sockets[1].onmessage({ data: JSON.stringify({ event_type: 'project_member_removed', project_id: project.id }) })
  assert.deepEqual(removals, [project.id])
})

test('project reconciliation queues one fresh request when a burst overlaps an older load', async () => {
  slots.length = 0
  const requests = []
  const load = () => new Promise(resolve => requests.push(resolve))
  function resource() {
    cursor = 0
    return useResource('projects', load)
  }
  const initial = resource().refresh()
  const { reconcile } = resource()
  reconcile()
  reconcile()
  reconcile()
  assert.equal(requests.length, 1)
  requests[0]([project, other])
  await initial
  assert.equal(requests.length, 2)
  requests[1]([other])
  await new Promise(setImmediate)
  assert.deepEqual(resource().data, [other])
  assert.equal(requests.length, 2)
})

function directoryFixture(t) {
  const originals = new Map(['document', 'window', 'WebSocket', 'location'].map(key => [key, globalThis[key]]))
  t.after(() => {
    slots.forEach(state => state?.cleanup?.())
    for (const [key, previous] of originals) {
      if (previous === undefined) delete globalThis[key]
      else globalThis[key] = previous
    }
  })
  globalThis.document = new EventTarget()
  globalThis.location = new URL('http://localhost/#chat')
  const polls = new Set()
  const timers = new Set()
  globalThis.window = Object.assign(new EventTarget(), {
    setTimeout(fn) { timers.add(fn); return fn }, clearTimeout: fn => timers.delete(fn),
    setInterval(fn) { polls.add(fn); return fn }, clearInterval: fn => polls.delete(fn),
  })
  globalThis.WebSocket = class { close() {} }
  slots.length = 0
  roomRequests.length = 0
  return { polls, timers }
}

test('chat directory hides removed rooms even if a project returns before the next load', async t => {
  directoryFixture(t)
  const both = { projects: [project, other] }
  renderWithEffects(ChatDirectory, both)
  roomRequests[0].resolve([{ id: 'private', type: 'group', last_message: { content: 'Private preview' } }])
  roomRequests[1].resolve([])
  await new Promise(setImmediate)
  assert.match(renderWithEffects(ChatDirectory, both), /Private preview/)
  renderWithEffects(ChatDirectory, { projects: [other] })
  assert.doesNotMatch(renderWithEffects(ChatDirectory, both), /Private preview/)
})

test('chat directory polls only when visible, aborts removed requests and recovers empty rooms', async t => {
  const { polls, timers } = directoryFixture(t)
  const initial = { projects: [project, other] }
  const next = { projects: [other] }
  const room = name => ({ id: name, name, type: 'group', unread_count: 0 })
  renderWithEffects(ChatDirectory, initial)
  roomRequests[0].resolve([room('Removed room')])
  roomRequests[1].resolve([room('Kept room')])
  await new Promise(setImmediate)
  assert.match(renderWithEffects(ChatDirectory, initial), /Removed room/)
  assert.equal(polls.size, 1)
  document.hidden = true
  polls.forEach(tick => tick())
  assert.equal(timers.size, 0)
  document.hidden = false
  polls.forEach(tick => tick())
  assert.equal(timers.size, 1)
  timers.forEach(run => run())
  timers.clear()
  assert.equal(roomRequests[2].id, project.id)
  const afterRemoval = renderWithEffects(ChatDirectory, next)
  assert.equal(polls.size, 1)
  assert.equal(roomRequests[2].signal.aborted, true)
  roomRequests[2].resolve([room('Removed room')])
  assert.doesNotMatch(afterRemoval, /Removed room/)
  assert.match(afterRemoval, /Kept room/)
  assert.doesNotMatch(renderWithEffects(ChatDirectory, next), /Removed room/)
  roomRequests[3].reject(new Error('rooms failed'))
  await new Promise(setImmediate)
  const failed = renderWithEffects(ChatDirectory, next)
  assert.doesNotMatch(failed, /Removed room|Kept room/)
  assert.match(failed, /role="alert"/)
  polls.forEach(tick => tick())
  timers.forEach(run => run())
  assert.equal(roomRequests[4].id, other.id)
  roomRequests[4].resolve([])
  await new Promise(setImmediate)
  const recovered = renderWithEffects(ChatDirectory, next)
  assert.doesNotMatch(recovered, /Removed room|Kept room|role="alert"|채팅방 다시 불러오기/)
  assert.match(recovered, /참여 중인 프로젝트 채팅이 없어요/)
  renderWithEffects(ChatDirectory, { projects: [] })
  assert.equal(polls.size, 0)
})

test('home surfaces off-filter reviews and expands every deadline group beyond six', () => {
  const entry = (id, due, role) => ({ project, task: { id, title: id, due, status: '진행 중', ...role } })
  const mine = [entry('waiting', '2026-12-14', { reviewer_id: 'me', review_status: 'requested' })]
  for (const due of ['2026-12-13','2026-12-14','2026-12-15']) {
    for (let i = 0; i < 13; i++) mine.push(entry(`${due}-${i}`, due, { assignee_ids: ['me'] }))
  }
  const markup = render(HomeDashboard, { projects: [project], memberId: 'me', today: '2026-12-14', notices: [], mine })
  assert.match(markup, /오늘 내가 검토할 일 1개/)
  assert.match(markup, /href="#project\/project\/work\/waiting"/)
  assert.equal((markup.match(/6 \/ 13/g) ?? []).length, 3)
})

test('reviewers who also own the work see only one actionable link', () => {
  const task = { id: 'owned', title: '내가 검토하는 일', due: '2026-12-14', status: '진행 중', assignee_ids: ['me'], reviewer_id: 'me', review_status: 'requested' }
  const markup = render(HomeDashboard, { projects: [project], memberId: 'me', today: '2026-12-14', notices: [], mine: [{ project, task }] })
  assert.equal((markup.match(/href="#project\/project\/work\/owned"/g) ?? []).length, 1)
})
