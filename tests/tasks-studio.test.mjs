import assert from 'node:assert/strict'
import test from 'node:test'
import { build } from 'esbuild'
import { createRequire } from 'node:module'

// Compile the real TypeScript entry in memory, with Node's React shared by the renderer.
async function load(entry, plugins = []) {
  const { outputFiles } = await build({
    entryPoints: [entry], bundle: true, write: false, platform: 'node', format: 'cjs',
    jsx: 'automatic', loader: { '.css': 'empty' }, external: ['react', 'react-dom'], plugins,
  })
  const mod = { exports: {} }
  new Function('module', 'exports', 'require', outputFiles[0].text)(mod, mod.exports, createRequire(import.meta.url))
  return mod.exports
}

const work = await load('src/api/work.ts')
test('my list requests both relationships and maps UTC timestamps to Seoul calendar dates', async t => {
  const row = { id: 'w', project_id: 'p', state: 'doing', review_status: 'requested',
    start_date: '2026-12-12T15:00:00Z', end_date: '2026-12-13T15:30:00Z' }
  const fetch = t.mock.method(globalThis, 'fetch', async () => Response.json({ data: { items: [row], total: 1 } }))
  const [task] = await work.listMyWork()
  assert.equal(fetch.mock.calls[0].arguments[0], '/api/work/me?relation=all&page=1&size=100')
  assert.equal(task.start_date, '2026-12-13')
  assert.equal(task.due, '2026-12-14')
  assert.equal(task.end_date, row.end_date)
  assert.equal(task.review_status, 'requested')
})
test('personal work renders a completed first page before the second page resolves', async t => {
  const row = id => ({ id, project_id: 'p', state: 'doing', start_date: '2026-12-12T15:00:00Z', end_date: '2026-12-13T15:30:00Z' })
  let complete
  const second = new Promise(resolve => { complete = resolve })
  const fetch = t.mock.method(globalThis, 'fetch', async url => url.includes('page=1')
    ? Response.json({ data: { items: [row('w1')], total: 2 } }) : second)
  let displayed
  const firstPage = new Promise(resolve => { displayed = resolve })
  const result = work.listMyWork(tasks => displayed(tasks.map(task => task.id)))
  try {
    assert.deepEqual(await Promise.race([firstPage, new Promise(resolve => setTimeout(() => resolve('no page published'), 100))]), ['w1'])
    assert.match(fetch.mock.calls[0].arguments[0], /page=1&size=40/)
  } finally { complete(Response.json({ data: { items: [row('w2')], total: 2 } })) }
  assert.deepEqual((await result).map(task => task.id), ['w1', 'w2'])
})
import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
const auth = { name: 'test-auth', setup(build) {
  build.onResolve({ filter: /\/AuthProvider$/ }, args => ({ path: args.path, namespace: 'auth' }))
  build.onLoad({ filter: /.*/, namespace: 'auth' }, () => ({ contents: `export const useAuth = () => ({ member: { id: 'me', username: '민' } })` }))
} }
const render = (Component, props) => renderToStaticMarkup(createElement(Component, props))
const project = { id: 'p', name: '디자인', leader_id: 'me', member_records: [
  { id: 'me', username: '민', email: 'me@example.test' }, { id: 'other', username: '민', email: 'other@example.test' },
] }
const initial = { title: '오탈자 확인', detail: '원본', source_message_id: 'm' }
const plan = { title: '수정', detail: '원본', start: '2026-12-12', due: '2026-12-13', ids: ['me'] }
test('editor names the audience, preloads the chat draft and keeps due unset until chosen', async () => {
  const { TaskEditor } = await load('src/tasks/TaskEditor.tsx', [auth])
  const html = render(TaskEditor, { project, initial })
  for (const text of ['디자인', '오탈자 확인', '원본', '나에게 배정', '동명이인 2', '내일', '초안', '담당자를 지정하지 않았어요']) assert.ok(html.includes(text), text)
  assert.doesNotMatch(html, /other@example\.test/)
  assert.match(html, /name="due"[^>]*value=""/)
})
test('saving from chat sends date-only KST bounds and source only on create; plan changes never resend state or legacy timestamps', async t => {
  const fetch = t.mock.method(globalThis, 'fetch', async () => Response.json({ data: {} }))
  await work.savePlan('p', plan, undefined, 'm')
  const task = { title: '기존', detail: plan.detail, id: 'w', start_date: plan.start, due: plan.due, assignee_ids: plan.ids }
  await work.savePlan('p', plan, task, 'm')
  await work.savePlan('p', { ...plan, due: '2026-12-14' }, task)
  const [create, edit, reschedule] = fetch.mock.calls.map(call => JSON.parse(call.arguments[1].body))
  assert.equal(create.all_day, true)
  assert.equal(create.source_message_id, 'm')
  assert.equal(new Date(create.start_date).toISOString(), '2026-12-11T15:00:00.000Z')
  assert.equal(new Date(create.end_date).toISOString(), '2026-12-13T14:59:59.000Z')
  assert.deepEqual(edit, { title: '수정' })
  assert.equal(reschedule.all_day, true)
  assert.equal(new Date(reschedule.end_date).toISOString(), '2026-12-14T14:59:59.000Z')
})
const task = { ...initial, id: 't', author_id: 'other', assignee_ids: ['me'], due: '2026-12-11', status: '진행 중' }
const entry = changes => ({ project, task: { ...task, ...changes } })
test('calendar offers a week agenda and labels open, late and completed work separately', async t => {
  t.mock.timers.enable({ apis: ['Date'], now: Date.parse('2026-12-12T15:10:00Z') })
  const { TaskCalendar } = await load('src/tasks/TaskCalendar.tsx')
  const html = render(TaskCalendar, { scope: 'test', entries: [entry({}), entry({ status: '완료' })], renderTask: () => null })
  assert.match(html, /주간/)
  assert.match(html, /완료 포함/)
  assert.match(html, /12월 11일, 미완료 1건, 지연 1건, 완료 1건/)
  assert.match(html, /aria-current="date"[^>]*12월 13일/)
})
test('personal buckets are exclusive, author + co-assignee appears only under assigned', async () => {
  const { matchesTaskRelation } = await load('src/tasks/taskList.ts')
  const rows = [['me', 'other'], ['other'], []].map(assignee_ids => ({ author_id: 'me', assignee_ids }))
  for (const [index, relation] of ['assigned', 'delegated', 'unassigned'].entries()) {
    assert.deepEqual(rows.filter(row => matchesTaskRelation(row, relation, 'me')), [rows[index]])
  }
})
test('project starts in four-lane board, ordered by due date, with readable status controls for assignees', async () => {
  const { TaskView } = await load('src/tasks/TaskView.tsx', [auth])
  const entries = [entry({ id: 'next', title: 'Later', due: '2026-12-15' }), entry({ title: 'Earlier' }),
    entry({ id: 'review', title: 'Review', review_status: 'requested', comment_count: 2, checklist_done: 1, checklist_total: 3 }),
    entry({ id: 'outside', assignee_ids: ['other'], title: 'Outside' })]
  const html = render(TaskView, { project, entries, memberFilter: 'me' })
  assert.deepEqual([...html.matchAll(/data-board-status="([^"]+)/g)].map(match => match[1]), ['시작 전', '진행 중', '검토 요청', '완료'])
  assert.ok(html.indexOf('Earlier') < html.indexOf('Later'))
  assert.ok(html.indexOf('Review') > html.indexOf('data-board-status="검토 요청"'))
  assert.match(html, /Earlier 상태/)
  assert.match(html, /완료로 이동/)
  assert.doesNotMatch(html, /Outside/)
  const reviewOptions = html.match(/<select aria-label="Review 진행 단계">(.*?)<\/select>/)?.[1]
  assert.match(reviewOptions ?? '', /시작 전으로 이동/)
  assert.doesNotMatch(reviewOptions ?? '', /완료로 이동/)
  assert.match(html, /댓글 2/)
  assert.match(html, /1 \/ 3/)
})
test('work activity uses authenticated nested endpoints; checklist writes strip server ids', async t => {
  const requestId = '3e1672cf-8d99-4b1c-9b5e-9c3ece11b089'
  const data = { events: [], checklist: [], review_request_id: requestId }
  const fetch = t.mock.method(globalThis, 'fetch', async url => url.endsWith('/a') ? new Response('bytes') : Response.json({ data }))
  const result = { kind: 'request', reviewer_id: 'other', body: '봐 주세요', url: 'https://example.org/',
    expected_material: { result_event_id: null, attachment_event_id: 'attachment-event' } }
  assert.deepEqual(await work.getActivity('p', 'w'), data)
  await work.postActivity('p', 'w', result)
  await work.putChecklist('p', 'w', [{ id: 'old', text: '확인', done: false }])
  await work.uploadAttachment('p', 'w', new File(['abc'], 'art.png', { type: 'image/png' }))
  assert.equal(await (await work.getAttachment('p', 'w', 'a')).text(), 'bytes')
  await work.handoverWork('p', 'w')
  await work.postActivity('p', 'w', { kind: 'approve', body: '', review_request_id: requestId })
  const calls = fetch.mock.calls.map(c => c.arguments)
  assert.deepEqual(calls.map(([url, init]) => `${init.method ?? 'GET'} ${url.replace('/api/project/p/work/w/', '')}`), [
    'GET activity', 'POST activity', 'PUT checklist', 'POST attachments', 'GET attachments/a', 'POST handover', 'POST activity',
  ])
  assert.deepEqual(JSON.parse(calls[1][1].body), result)
  assert.deepEqual(JSON.parse(calls[2][1].body), { items: [{ text: '확인', done: false }] })
  assert.equal(calls[3][1].body.get('file').name, 'art.png')
  assert.equal(new Headers(calls[3][1].headers).has('content-type'), false)
  assert.deepEqual(JSON.parse(calls[6][1].body), { kind: 'approve', body: '', review_request_id: requestId })
})
test('board reserves a private thumbnail without exposing an unauthenticated attachment URL', async () => {
  const { TaskView } = await load('src/tasks/TaskView.tsx', [auth])
  const html = render(TaskView, { project, entries: [entry({ preview_id: 'private-file' })] })
  assert.match(html, /st-thumb/)
  assert.doesNotMatch(html, /private-file/)
})
test('Seoul date is today even in the Americas and status particles are correct', async t => {
  const tz = process.env.TZ
  process.env.TZ = 'America/Los_Angeles'
  t.after(() => { if (tz) process.env.TZ = tz; else delete process.env.TZ })
  t.mock.timers.enable({ apis: ['Date'], now: Date.parse('2026-12-10T16:10:00Z') })
  const { TaskView } = await load('src/tasks/TaskView.tsx', [auth])
  const html = render(TaskView, { project, entries: [entry({ status: '할 일' })] })
  assert.match(html, /오늘 마감/)
  assert.match(html, /진행 중으로 이동/)
})
async function detail(changes, overrides) {
  const { TaskDetail } = await load('src/tasks/TaskDetail.tsx', [auth])
  return render(TaskDetail, { project: { ...project, ...overrides, tasks: [{ ...task, ...changes }] }, taskId: task.id, returnTo: '#tasks/all' })
}
test('assignee has planning and state controls without losing contact or handover actions', async () => {
  const html = await detail({ detail: '파일 https://example.org/' })
  assert.match(html, /href="https:\/\/example.org\/"/)
  assert.match(html, /<select[^>]*aria-label="오탈자 확인 진행 단계"/)
  assert.match(html, /내 할 일/)
  assert.match(html, /<button[^>]*>할 일 수정/)
  assert.match(html, /담당자 배정은 작성자만/)
  assert.match(html, /민.*님과 채팅/)
  const viewer = await detail({ assignee_ids: [] })
  assert.match(viewer, /민.*님과 채팅/)
  assert.match(viewer, /도움 요청과 인계 제안/)
  assert.match(viewer, /작성자와 담당자/)
  assert.doesNotMatch(viewer, /오탈자 확인 상태|할 일 인계받기|<button[^>]*>할 일 수정/)
  assert.match(await detail({ author_id: 'gone' }), /할 일 인계받기/)
  assert.doesNotMatch(await detail({ author_id: 'gone' }, { leader_id: 'other' }), /할 일 인계받기/)
  assert.match(await detail({ author_id: 'me' }), /할 일 수정/)
})
test('legacy task snapshots need explicit per-group confirmation without dropping the draft', async t => {
  const legacy = { ...plan, start: '2026-12-09', ids: ['other'] }
  const previous = Object.getOwnPropertyDescriptor(globalThis, 'sessionStorage')
  Object.defineProperty(globalThis, 'sessionStorage', { configurable: true, value: { getItem: () => JSON.stringify(legacy) } })
  t.after(() => {
    if (previous) Object.defineProperty(globalThis, 'sessionStorage', previous)
    else delete globalThis.sessionStorage
  })
  const { TaskEditor } = await load('src/tasks/TaskEditor.tsx', [auth])
  const current = { ...task, title: '새 제목', detail: '새 내용', start_date: plan.start, due: plan.due, all_day: true }
  const html = render(TaskEditor, { project, task: current })
  assert.match(html, /value="수정"/)
  assert.match(html, /최신 제목 사용/)
  assert.match(html, /최신 내용 사용/)
  assert.match(html, /최신 일정 사용/)
  assert.doesNotMatch(html, /최신 담당자 사용/)
  assert.match(html, /type="submit" disabled/)
  const owner = render(TaskEditor, { project, task: { ...current, author_id: 'me' } })
  assert.match(owner, /최신 담당자 사용/)
})
test('converged assignment and untouched empty detail produce no PATCH, including reordered IDs', async t => {
  const fetch = t.mock.method(globalThis, 'fetch', async () => Response.json({ data: {} }))
  const current = { ...task, start_date: plan.start, due: plan.due, author_id: 'me', detail: undefined, assignee_ids: ['me', 'other'] }
  await work.savePlan('p', { ...plan, title: current.title, detail: '', ids: ['other', 'me'] }, current, undefined, 'me')
  assert.deepEqual(fetch.mock.calls.map(call => JSON.parse(call.arguments[1].body)), [])
})
test('assignment and timed schedule baselines survive remount, mode changes and explicit resolution', async () => {
  const { taskPlan, applyEdits, changePlan, planConflicts, resolveEdit } = await load('src/tasks/taskDraft.ts')
  const timed = { ...task, start_date: plan.start, due: plan.due, all_day: false,
    start_at: '2026-12-12T10:12:34+09:00', end_date: '2026-12-13T11:15:42+09:00' }
  const base = taskPlan(timed)
  const edits = JSON.parse(JSON.stringify(changePlan(base, {}, { dueTime: '15:10', ids: ['me', 'other'] })))
  const remote = taskPlan({ ...timed, all_day: true, assignee_ids: ['other'], title: '서버 제목' })
  const restored = applyEdits(remote, edits)
  assert.equal(restored.title, '서버 제목')
  assert.equal(restored.allDay, false)
  assert.equal(restored.dueTime, '15:10')
  assert.deepEqual(planConflicts(remote, edits), ['ids', 'schedule'])
  const chosen = resolveEdit(remote, resolveEdit(remote, edits, 'ids', false), 'schedule', true)
  assert.deepEqual(planConflicts(remote, chosen), [])
  assert.deepEqual(applyEdits(remote, chosen).ids, ['other'])
  assert.deepEqual(planConflicts({ ...remote, due: '2026-12-25' }, chosen), ['schedule'])
  assert.deepEqual(planConflicts(taskPlan({ ...timed, assignee_ids: ['other', 'me'], end_date: '2026-12-13T15:10:00+09:00' }), edits), [])
  assert.deepEqual(planConflicts(taskPlan({ ...timed, end_date: '2026-12-13T11:15:59+09:00' }), edits), ['schedule'])
})
test('editing keeps assignment and deletion author-only even for stale assignment drafts', async t => {
  const { TaskEditor } = await load('src/tasks/TaskEditor.tsx', [auth])
  const editor = changes => render(TaskEditor, { project, task: { ...task, ...changes }, onDeleted() {} })
  const worker = editor({})
  assert.match(worker, /할 일 수정/)
  assert.doesNotMatch(worker, /할 일 삭제|담당자 선택|선택 해제|나에게 배정/)
  const author = editor({ author_id: 'me' })
  assert.match(author, /할 일 삭제/)
  assert.match(author, /담당자 선택/)
  assert.doesNotMatch(editor({ assignee_ids: [] }), /<form/)
  const fetch = t.mock.method(globalThis, 'fetch', async () => Response.json({ data: {} }))
  const current = { ...task, start_date: plan.start, due: plan.due }
  const stale = { ...plan, ids: ['other'] }
  await work.savePlan('p', stale, current, undefined, 'me')
  await work.savePlan('p', stale, { ...current, author_id: 'me' }, undefined, 'me')
  assert.deepEqual(fetch.mock.calls.map(call => JSON.parse(call.arguments[1].body)), [
    { title: '수정' }, { title: '수정', assignee_ids: ['other'] },
  ])
})
test('only the requested reviewer decides, only collaborators submit results, all members can comment', async () => {
  const waiting = { review_status: 'requested', reviewer_id: 'me', assignee_ids: [] }
  const review = await detail(waiting)
  assert.match(review, /<button[^>]*>수정 요청하기/)
  assert.match(review, /<button[^>]*>이 결과 승인/)
  assert.doesNotMatch(review, /오탈자 확인 상태|결과 등록/)
  const other = await detail({ ...waiting, reviewer_id: 'other' })
  assert.doesNotMatch(other, /수정 요청하기|이 결과 승인|결과 등록/)
  assert.match(other, /댓글 남기기/)
  const changes = await detail({ review_status: 'changes' })
  assert.match(changes, /결과 등록/)
  assert.match(changes, /다시 검토 요청/)
  assert.doesNotMatch(changes, /완료로 이동/)
})
test('detail offers non-final stages during review and after approval to contributors only', async () => {
  const waiting = { review_status: 'requested', reviewer_id: 'other' }
  for (const role of [{ author_id: 'me', assignee_ids: [] }, { author_id: 'other', assignee_ids: ['me'] }]) {
    const pending = await detail({ ...waiting, ...role, status: '진행 중' })
    assert.match(pending, /진행 단계[\s\S]*<option value="할 일">시작 전/)
    assert.doesNotMatch(pending, /<option value="완료"|완료로 바꾸기/)
    const approved = await detail({ ...role, review_status: 'approved', status: '진행 중' })
    assert.match(approved, /진행 단계[\s\S]*<option value="할 일">시작 전/)
    assert.doesNotMatch(approved, /완료로 바꾸기/) // Require freshly read revision status before completion.
    assert.doesNotMatch(approved, /<option value="완료"/)
  }
  for (const review_status of ['requested', 'approved']) {
    const viewer = await detail({ review_status, reviewer_id: 'me', author_id: 'other', assignee_ids: [] })
    assert.doesNotMatch(viewer, /<select[^>]*진행 단계|할 일 완료로 이동/)
  }
})
test('comments, change history and checklist expose their own content and preserve edit permissions', async () => {
  const { ActivityFeed, ChangeHistory, Checklist } = await load('src/tasks/ActivityFeed.tsx', [auth])
  const events = ['result', 'attachment', 'request', 'comment'].map((kind, i) => ({
    id: String(i), actor_id: 'other', created_at: `2026-12-11T0${i}:00:00Z`, kind, body: `이벤트${i}`,
  }))
  Object.assign(events[0], { url: 'https://example.org/', version: 3 })
  Object.assign(events[1], { filename: '교정.pdf', content_type: 'application/pdf', attachment_id: 'private' })
  Object.assign(events[2], { reviewer_id: 'me' })
  const comments = render(ActivityFeed, { project, events })
  assert.match(comments, /이벤트3/)
  assert.doesNotMatch(comments, /이벤트0|교정\.pdf|검토 요청/)
  const history = render(ChangeHistory, { project, task, events })
  for (const text of ['교정.pdf', '동명이인 2', '검토 요청', '동명이인 1', 'v3', 'href="https://example.org/"']) assert.ok(history.includes(text), text)
  assert.doesNotMatch(history, /example\.test/)
  assert.doesNotMatch(history, /이벤트3|private/)
  const checklist = { project, task, items: [{ id: 'a', text: '오탈자 대조', done: true }] }
  const viewer = render(Checklist, { ...checklist, editable: false })
  assert.match(viewer, /오탈자 대조/)
  assert.match(viewer, /disabled=""/)
  assert.doesNotMatch(viewer, /항목 추가|오탈자 대조 수정|오탈자 대조 삭제/)
  const editable = render(Checklist, { ...checklist, editable: true })
  for (const action of ['항목 추가', '오탈자 대조 수정', '오탈자 대조 삭제']) assert.ok(editable.includes(action), action)
  assert.doesNotMatch(editable, /type="checkbox"[^>]*disabled/)
  const full = Array.from({ length: 100 }, (_, id) => ({ id: String(id), text: '대조', done: false }))
  assert.doesNotMatch(render(Checklist, { ...checklist, items: full, editable: true }), /항목 추가/)
})
test('upload is available to contributors and never anonymous bystanders; approval is not a completion promise', async () => {
  const html = await detail({})
  assert.match(html, /type="file"/)
  assert.match(html, /application\/pdf/)
  assert.match(html, /팀에 올릴 파일 선택/)
  assert.match(html, /파일을 올리면 팀에 바로 공개돼요/ )
  assert.doesNotMatch(html, /이 파일을 팀에 올리기/)
  assert.doesNotMatch(await detail({ assignee_ids: [] }), /type="file"/)
  assert.doesNotMatch(await detail({ review_status: 'requested' }), /승인하면 완료로 이동/)
  assert.doesNotMatch(await detail({ review_status: 'approved' }), /승인하면 완료로 이동/ )
})
test('short dated plans allow an empty description; editor respects server field limits', async () => {
  const { TaskEditor } = await load('src/tasks/TaskEditor.tsx', [auth])
  const html = render(TaskEditor, { project, initial: { title: '검수', detail: '', source_message_id: null } })
  assert.doesNotMatch(html, /<textarea[^>]*required/)
  assert.match(html, /<input(?=[^>]*name="title")[^>]*maxLength="300"/)
  assert.match(html, /<textarea(?=[^>]*name="detail")[^>]*maxLength="20000"/)
})
test('rejects oversized private files without sending a multipart body', async t => {
  const fetch = t.mock.method(globalThis, 'fetch', async () => Response.json({ data: null }))
  await assert.rejects(async () => work.uploadAttachment('p', 'w', new File([new Uint8Array(10 * 1024 * 1024 + 1)], 'art.png', { type: 'image/png' })), /10 MiB/)
  assert.equal(fetch.mock.callCount(), 0)
})
test('checklist edit and delete actions are quiet icon buttons that keep their accessible names', async () => {
  const { Checklist } = await load('src/tasks/ActivityFeed.tsx', [auth])
  const props = { project, task, editable: true, blocked: false, clearError() {}, mutate: async () => true }
  const html = render(Checklist, { ...props, items: [{ id: 'a', text: '설문 표 확인', done: false }] })
  assert.match(html, /<button[^>]*class="st-icon-button"[^>]*aria-label="설문 표 확인 수정"[^>]*><svg/)
  assert.match(html, /<button[^>]*class="st-icon-button st-icon-danger"[^>]*aria-label="설문 표 확인 삭제"[^>]*><svg/)
  assert.doesNotMatch(html, />수정<|>×</)
  const readonly = render(Checklist, { ...props, editable: false, items: [{ id: 'a', text: '설문 표 확인', done: false }] })
  assert.doesNotMatch(readonly, /st-icon-button/)
})
test('a long thread does not push the latest comment or result into the change history', async () => {
  const { ActivityFeed, ChangeHistory } = await load('src/tasks/ActivityFeed.tsx', [auth])
  const events = ['result', 'attachment', ...Array(14).fill('comment'), 'request'].map((kind, i) => ({
    id: String(i), actor_id: 'other', created_at: new Date(1000 * i).toISOString(), kind, body: `comment-${i}`,
  }))
  Object.assign(events[0], { url: 'https://example.org/art', version: 4, body: '' })
  Object.assign(events[1], { attachment_id: 'art', filename: '인쇄용.pdf', content_type: 'application/pdf', body: '' })
  Object.assign(events.at(-1), { reviewer_id: 'me', version: 4, body: '검수 요청' })
  const comments = render(ActivityFeed, { project, events })
  assert.match(comments, /comment-15/)
  assert.doesNotMatch(comments, /comment-14|인쇄용\.pdf/)
  assert.match(comments, /이전 댓글 보기/)
  const history = render(ChangeHistory, { project, task, events })
  assert.match(history, /href="https:\/\/example.org\/art"/)
  assert.match(history, /인쇄용.pdf/)
  assert.match(history, /<p><[^>]*>검수 요청<\//)
  assert.doesNotMatch(history, /내용 보기|내용 닫기/)
  assert.doesNotMatch(history, /comment-15/)
})