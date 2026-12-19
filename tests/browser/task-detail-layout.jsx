import { createRoot } from 'react-dom/client'
import { replaceSession } from '../../src/api/client'
import { TaskDetail } from '../../src/tasks/TaskDetail'
import '../../src/styles.css'

const pause = ms => new Promise(resolve => setTimeout(resolve, ms))
const $ = (selector, root = document) => root.querySelector(selector)
const visible = el => el?.getClientRects().length > 0
const button = (label, root = document) => [...root.querySelectorAll('button')].find(node => visible(node) && node.textContent.trim() === label)
const check = (ok, message) => { if (!ok) throw Error(message) }
const until = async (test, message) => {
  for (let i = 0; i < 100; i++) { const value = test(); if (value) return value; await pause(22) }
  throw Error(message)
}
const click = (label, root) => { const node = button(label, root); check(node && !node.disabled, 'No runnable action: ' + label); node.focus(); node.click() }
const tab = index => [...document.querySelectorAll('[role=tab]')][index]
const useTab = async index => { tab(index).click(); await until(() => tab(index).matches('[aria-selected=true]'), 'Tab did not activate') }
const panel = () => $('[role=tabpanel]:not([hidden])')
const fill = (el, value) => {
  const select = el instanceof HTMLSelectElement
  Object.getOwnPropertyDescriptor(select ? HTMLSelectElement.prototype : el instanceof HTMLInputElement ? HTMLInputElement.prototype : HTMLTextAreaElement.prototype, 'value').set.call(el, value)
  el.dispatchEvent(new Event(select ? 'change' : 'input', { bubbles: true }))
}
const writes = [], errors = []
addEventListener('error', event => errors.push(event.message))
addEventListener('unhandledrejection', event => errors.push(String(event.reason)))
const reportError = console.error
console.error = (...args) => { errors.push(args.join(' ')); reportError(...args) }
const member = window.fixtureMember = { member: { id: 'owner' } }
replaceSession({ access_token: 'fixture', refresh_token: 'fixture' })
const width = Number(new URL(location.href).searchParams.get('width'))
const start = '2026-12-16T11:00:00+09:00'
const work = { id: 'w', work_number: 19, title: '발표 자료 최종 검토', detail: '발표 자료에서 설문 결과 표와 출처를 확인해요.', author_id: 'owner',
  assignee_ids: ['worker'], reviewer_id: 'reviewer', state: 'doing', review_status: null, all_day: true, start_date: start, end_date: start }
const people = [['owner', '지우'], ['worker', '태민'], ['reviewer', '서윤'], ['guest', '민서']].map(([id, username]) => ({ id, username }))
const project = { id: 'p', name: '발표', leader_id: 'owner', member_records: people,
  tasks: [{ ...work, status: '진행 중', due: '2026-12-16' }] }
const events = [], issues = []
let active = null, n = 0, checklist = [{ id: 'format', text: '설문 표 단위 표시', done: false }]
const event = (kind, extra = {}) => ({ id: 'e'+(++n), kind, actor_id: member.member.id, body: '',
  created_at: new Date(Date.UTC(2026, 11, 16, 4, 0, n)).toISOString(), ...extra })
const png = Uint8Array.from(atob('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+X6ioAAAAASUVORK5CYII='), x => x.charCodeAt(0))
const response = data => Response.json({ data })
window.fetch = async (url, init) => {
  const path = new URL(url, location.href).pathname.replace(/^\/api\/project\/p/, '')
  const method = init?.method ?? 'GET'
  const payload = typeof init?.body === 'string' ? JSON.parse(init.body) : undefined
  if (method !== 'GET') writes.push({ path, method, payload })
  await pause(17)
  if (init?.signal?.aborted) throw new DOMException('Aborted', 'AbortError')
  if (method === 'GET') {
    if (path === '/work/w') return response(work)
    if (path === '/coordination') return response({ people: people.map(({ id, username }) => ({ id, name: username })),
      works: [work, { id: 'before', title: '설문 원본 취합', state: 'doing', assignee_ids: ['worker'] }],
      requests: [], offline: [], evidence: [], dependencies: [{ work_id: 'w', upstream_id: 'before' }] })
    if (path === '/submission') return response({ plan: { conditions: [{ id: 'format', label: '자료 규격 확인', work_id: 'w' }] }, checks: [{ id: 'format', issue: 'size' }] })
    if (path === '/work/w/activity') return response({ events, checklist, review_request_id: active })
    if (path === '/work/w/revisions') return response(issues)
    if (path.startsWith('/work/w/attachments/')) return new Response(png, { headers: { 'Content-Type': 'image/png' } })
  }
  if (method === 'POST' && path === '/work/w/attachments') {
    const file = init.body.get('file')
    const entry = event('attachment', { attachment_id: 'file-'+n, filename: file.name, content_type: file.type })
    events.push(entry)
    return response(entry)
  }
  if (method === 'PATCH' && path === '/work/w/revisions/required') {
    const issue = issues[0]
    check(payload.revision === issue.revision, 'revision was not pinned')
    if (payload.action === 'respond') Object.assign(issue, { status: 'responded', response: events.find(row => row.id === payload.response_event_id), changed_location: payload.changed_location })
    else if (payload.action === 'resolve') issue.status = 'resolved'
    issue.revision++
    return response(issue)
  }
  if (method === 'POST' && path === '/work/w/activity') {
    const latest = events.findLast(row => row.kind === 'attachment')
    if (payload.kind === 'request') {
      check(payload.expected_material.attachment_event_id === latest.id && payload.expected_material.result_event_id === null, 'material IDs changed')
      check(issues[0].status === 'responded', 'requested before linking')
      const row = event('request', { ...payload, attachment_id: latest.attachment_id, filename: latest.filename, content_type: latest.content_type })
      active = row.id; work.review_status = 'requested'; events.push(row); return response(row)
    }
    if (payload.kind === 'approve') {
      check(payload.review_request_id === active && issues[0].status === 'resolved', 'approved stale or unresolved material')
      work.review_status = 'approved'; active = null
    }
    events.push(event(payload.kind, payload)); return response(events.at(-1))
  }
  if (method === 'PATCH' && path === '/work/w') { Object.assign(work, payload); return response(work) }
  if (method === 'PUT' && path === '/work/w/checklist') {
    check(JSON.stringify(payload.expected_items) === JSON.stringify(checklist), 'checklist snapshot not pinned')
    check(payload.items.every(item => !('id' in item)), 'client supplied item ids')
    checklist = payload.items.map((item, index) => ({ id: checklist[index]?.text === item.text ? checklist[index].id : `row-${writes.length}-${index}`, ...item }))
    return response(checklist)
  }
  errors.push(`Unmapped: ${method} ${path}`)
  return Response.json({}, { status: 500 })
}
function chooseFile(name) {
  const selected = new DataTransfer()
  selected.items.add(new File([png], name, { type: 'image/png' }))
  const picker = $('input[type=file]', panel())
  check(picker, 'file chooser missing in current panel')
  picker.files = selected.files
  picker.dispatchEvent(new Event('change', { bubbles: true }))
}

const root = createRoot($('#root'))
function view(role, mountKey = role) {
  member.member.id = role
  const task = { ...work, status: work.state === 'done' ? '완료' : '진행 중', due: '2026-12-16' }
  root.render(<div className="studio">
    <TaskDetail key={mountKey} project={{ ...project, tasks: [task] }} taskId="w" reload={async () => {}} />
    <nav className="mobile-nav" aria-label="모바일 메뉴"><a href="#home">홈</a><a href="#tasks">내 할 일</a></nav>
  </div>)
}
const bannerButton = () => $('.tp-next-action button')
const ready = async label => until(() => bannerButton()?.textContent === label && !bannerButton().disabled && bannerButton(), 'Missing primary: ' + label)
const reload = () => window.dispatchEvent(new Event('teampling:activity'))

async function verifyAssignmentConflict() {
  const form = $('.st-editor'), count = writes.length
  const before = { ...work }
  click('나에게 배정', form)
  await until(() => !button('나에게 배정', form), 'author edit not applied')
  Object.assign(work, { assignee_ids: ['worker', 'reviewer'], all_day: false, end_date: '2026-12-18T01:22:37Z' })
  click('저장', form)
  await until(() => button('최신 담당자 사용', form), 'assignment overlap not detected')
  check(writes.length === count && !button('나에게 배정', form) && $('[name=dueTime]', form)?.value === '10:22',
    'assignment conflict lost selection or did not refresh the schedule')
  click('최신 담당자 사용', form)
  await until(() => button('나에게 배정', form) && !button('저장', form).disabled, 'assignment not restored')
  click('저장', form)
  await until(() => !form.isConnected && $('.tp-quick-facts')?.innerText.includes('10:22'), 'no-op save did not finish')
  check(writes.length === count && work.end_date === '2026-12-18T01:22:37Z', 'unchanged form sent a PATCH')
  Object.assign(work, before)
}

async function reopenTitleDraft() {
  const count = writes.length
  click('할 일 수정', panel())
  const first = await until(() => $('.st-editor'), 'missing initial editor')
  check($('[name=detail]', first).value === work.detail && $('[name=due]', first).value === '2026-12-16', 'wrong draft baseline')
  const title = '담당자의 제목 초안'
  fill($('[name=title]', first), title)
  click('닫기', first)
  await ready('파일·결과 올리기')
  const detail = '작성자가 바꾼 내용', end = '2026-12-20T23:59:59+09:00'
  Object.assign(work, { detail, end_date: end })
  reload()
  await until(() => $('.tp-detail-meta')?.innerText.includes(detail) && !button('할 일 수정')?.disabled, 'author changes not visible')
  click('할 일 수정', panel())
  const next = await until(() => $('.st-editor'), 'draft did not reopen')
  check($('[name=title]', next).value === title, 'local title lost')
  const fresh = $('[name=detail]', next).value === detail && $('[name=due]', next).value === '2026-12-20'
  click('저장', next)
  await until(() => $('.tp-task-heading h2')?.innerText === title, 'title not saved')
  check(writes.length === count + 1 && JSON.stringify(writes.at(-1).payload) === JSON.stringify({ title }) &&
    work.detail === detail && work.end_date === end, 'title draft overwrote author changes: ' + JSON.stringify(writes.at(-1)))
  check(fresh, 'restored fields were stale')

  click('할 일 수정', panel())
  const conflict = await until(() => $('.st-editor'), 'cannot reopen for overlap')
  fill($('[name=title]', conflict), '보존할 제목')
  fill($('[name=detail]', conflict), '다른 항목의 초안')
  // No activity signal: only the save preflight can see this edit.
  work.title = '작성자의 최신 제목'
  click('저장', conflict)
  await until(() => $('[role=alert]', conflict)?.innerText.includes('제목') || writes.length > count + 1, 'missing overlap warning')
  check(writes.length === count + 1 && $('[name=title]', conflict).value === '보존할 제목' &&
    $('[name=detail]', conflict).value === '다른 항목의 초안', 'overlapping edit was submitted or lost')
  check(conflict.innerText.includes(work.title), 'new title not available for comparison')
  check(document.activeElement === $('[role=alert]', conflict), 'save did not bring the conflict into focus')
  click('최신 제목 사용', conflict)
  await until(() => $('[name=title]', conflict).value === work.title, 'could not accept latest title')
  click('저장', conflict)
  await until(() => $('.tp-detail-meta')?.innerText.includes('다른 항목의 초안'), 'remaining edit lost')
  check(writes.length === count + 2 && JSON.stringify(writes.at(-1).payload) === '{"detail":"다른 항목의 초안"}', 'conflict resolution resent title')
}

async function editPlanAsAssignee() {
  view('worker')
  await until(() => button('지우님과 채팅'), 'assignee lost the contact action')
  await ready('파일·결과 올리기')
  await reopenTitleDraft()
  click('할 일 수정', panel())
  const form = await until(() => $('.st-editor'), 'assignee could not edit')
  check(!$('.st-danger,.st-options,.st-people button', form) && !form.innerText.includes('담당자 선택'), 'assignee can delete or reassign')
  fill($('[name=title]', form), '수정 발표 자료 검토')
  fill($('[name=detail]', form), '담당자가 수정한 내용')
  fill($('[name=due]', form), '2026-12-18')
  check(visible($('.tp-all-day', form)) && visible($('[name=start]', form)), 'schedule fields are hidden behind a disclosure')
  $('.tp-all-day input', form).click()
  await until(() => visible($('[name=startTime]', form)), 'time controls missing')
  fill($('[name=start]', form), '2026-12-17')
  fill($('[name=startTime]', form), '09:20')
  fill($('[name=dueTime]', form), '17:50')
  check(document.documentElement.scrollWidth <= width, 'assignee editor overflow')
  click('저장', form)
  await until(() => $('.tp-task-heading h2')?.innerText === '수정 발표 자료 검토' && $('.tp-detail-meta').innerText.includes('담당자가 수정한 내용'), 'assignee save did not refresh detail')
  const patch = writes.at(-1)
  check(patch.method === 'PATCH' && patch.path === '/work/w' && !('state' in patch.payload) && !('assignee_ids' in patch.payload) &&
    patch.payload.all_day === false && patch.payload.start_date === '2026-12-17T09:20:00+09:00' && patch.payload.end_date === '2026-12-18T17:50:00+09:00', 'unexpected plan patch')
  const stage = $('.st-state select')
  fill(stage, '할 일')
  await until(() => work.state === 'planned' && !stage.disabled && stage.value === '할 일', 'assignee could not move stage')
  check(JSON.stringify(writes.at(-1).payload) === '{"state":"planned"}', 'stage change resent plan')
  fill(stage, '진행 중')
  await until(() => work.state === 'doing' && !stage.disabled && stage.value === '진행 중', 'stage did not restore')
  click('할 일 수정', panel())
  await until(() => $('.st-editor'), 'editor did not reopen')
  fill($('.st-editor [name=title]'), '권한이 사라진 초안')
  const count = writes.length
  work.assignee_ids = []
  click('저장', $('.st-editor'))
  await until(() => $('[role=alert]')?.innerText.includes('권한'), 'stale role was not rejected')
  check(writes.length === count, 'lost assignment still submitted changes')
  click('닫기')
  await until(() => $('.st-checklist') && !button('할 일 수정'), 'revoked assignee can edit')
  check(!$('.st-state select') && !$('.st-checklist button') && $('.st-checklist input').disabled, 'revoked assignee retained controls')
  work.assignee_ids = ['worker']
  reload()
  await until(() => button('할 일 수정') && !button('할 일 수정').disabled, 'new assignment did not restore editing')
}

async function editChecklistAsAssignee() {
  const list = $('.st-checklist')
  const add = $('input[aria-label="새 항목"]', list)
  check(visible(add), 'assignee cannot add items')
  fill(add, '발표 검수')
  await until(() => !button('항목 추가', list)?.disabled, 'add remained disabled')
  click('항목 추가', list)
  await until(() => list.innerText.includes('발표 검수') && !add.disabled, 'new checklist row not shown')
  check(checklist.length === 2 && checklist[0].done && !checklist[1].done, 'add changed existing flags')
  const editFirst = async () => {
    const edit = $('button[aria-label="설문 표 단위 표시 수정"]', list)
    check(visible(edit) && !edit.disabled, 'assignee cannot edit checklist text')
    edit.click()
    return until(() => $('input[aria-label="항목 내용 수정"]', list), 'inline editor missing')
  }
  const input = await editFirst()
  check(input.value === checklist[0].text && document.activeElement === input, 'checklist editor not prefilled or focused')
  fill(input, '   ')
  await until(() => button('저장', list).disabled, 'blank label allowed')
  fill(input, '  설문 표 확인  ')
  await until(() => !button('저장', list).disabled, 'checklist save blocked')
  check(document.documentElement.scrollWidth <= width && list.scrollWidth <= list.clientWidth, 'checklist editor overflow')
  click('저장', list)
  await until(() => list.innerText.includes('설문 표 확인') && !add.disabled, 'renamed label not shown')
  check(checklist[0].text === '설문 표 확인' && checklist[0].done && !checklist[1].done, 'rename lost completion flags')
  const toggle = $('input[type=checkbox]', list)
  toggle.click()
  await until(() => !toggle.checked && !add.disabled, 'assignee cannot toggle')
  check(checklist.every(item => !item.done), 'toggle changed other flags')
  const remove = $('button[aria-label="발표 검수 삭제"]', list)
  const confirm = window.confirm
  let asked = false
  try {
    window.confirm = message => { asked = message.includes('발표 검수'); return true }
    remove.click()
    await until(() => !remove.isConnected && !add.disabled, 'assignee cannot remove')
  } finally { window.confirm = confirm }
  check(asked && checklist.length === 1 && checklist[0].text === '설문 표 확인', 'deletion not confirmed or wrong item removed')
  $('button[aria-label="설문 표 확인 수정"]', list).click()
  const stale = await until(() => $('input[aria-label="항목 내용 수정"]', list), 'cannot reopen row')
  fill(stale, '다른 사람의 작업 덮어쓰기')
  await until(() => !button('저장', list).disabled, 'stale test setup failed')
  const count = writes.length
  checklist[0].done = true
  click('저장', list)
  await until(() => list.parentElement.innerText.includes('체크리스트가 바뀌었어요'), 'concurrent checklist edit was not detected')
  check(writes.length === count && checklist[0].text === '설문 표 확인', 'stale edit overwrote newer data')
  check(list.parentElement.querySelectorAll('[role=alert]').length === 1, 'duplicate stale editor alerts')
  click('닫기', list)
  await until(() => !add.disabled && !list.parentElement.querySelector('[role=alert]'), 'stale edit could not be dismissed')
  fill(add, '권한 변경 이후 추가')
  await until(() => !button('항목 추가', list).disabled, 'add did not recover')
  work.assignee_ids = []
  click('항목 추가', list)
  await until(() => $('.st-checklist [role=alert]')?.innerText.includes('권한') && !button('할 일 수정'), 'missing role-change feedback')
  click('닫기', $('.st-checklist'))
  await until(() => !$('.st-checklist button') && $('.st-checklist input')?.disabled, 'revoked role retained editing tools')
  check(writes.length === count, 'checklist mutation sent after permission was revoked')
  work.assignee_ids = ['worker']
}

async function verify() {
  check(innerWidth === width, `Expected iframe width ${width}, got ${innerWidth}`)
  view('owner')
  const cta = await ready('파일·결과 올리기')
  await until(() => $('.tp-task-summary')?.innerText.includes('설문 원본 취합') && $('.tp-task-summary').innerText.includes('자료 규격 확인'), 'Sidebar is missing dependencies or submission status')
  check($('.tp-task-heading h2').textContent === work.title, 'wrong task loaded')
  check(document.querySelectorAll('.tp-next-action button').length === 1, 'multiple primary actions')
  check(!$('.st-detail details'), 'task detail contains vertical disclosures')
  check(document.documentElement.scrollWidth <= width, 'task detail has horizontal overflow')
  const rail = $('.tp-task-summary')
  const rect = cta.getBoundingClientRect()
  check(rect.height >= 44 && rect.top >= 0 && rect.bottom <= innerHeight, 'primary action is off screen')
  const geometry = { cta: Math.round(rect.bottom), sidebar: getComputedStyle(rail).position }
  if (width < 800) {
    check(getComputedStyle(cta.parentElement).position === 'fixed', 'mobile actions are not fixed')
    check(rect.bottom <= $('.mobile-nav').getBoundingClientRect().top, 'action covers the bottom navigation')
  } else {
    check(geometry.sidebar === 'sticky' && rail.getBoundingClientRect().left > $('.tp-detail-main').getBoundingClientRect().left, 'desktop summary is not sticky on the right')
  }
  tab(0).focus(); tab(0).dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowRight', bubbles: true }))
  await until(() => tab(1).matches('[aria-selected=true]'), 'keyboard did not switch tabs')
  check(document.activeElement === tab(1) && $('.tp-task-tabpanel[hidden]'), 'keyboard focus or hidden panels incorrect')
  tab(1).dispatchEvent(new KeyboardEvent('keydown', { key: 'End', bubbles: true }))
  await until(() => tab(3).matches('[aria-selected=true]'), 'End did not reach comments')
  fill($('textarea', panel()), '댓글 초안 유지')
  click('파일·결과 올리기')
  await until(() => tab(1).matches('[aria-selected=true]'), 'primary did not open materials')
  check(document.activeElement.getAttribute('aria-label') === '현재 결과물', 'primary did not focus the destination')
  chooseFile('초안.png')
  await until(() => button('이 파일을 팀에 올리기'), 'staged upload not shown')
  check(!writes.length && panel().innerText.includes('아직 팀에 공개되지 않았어요'), 'choose unexpectedly published a file')
  click('파일 선택 취소')
  await useTab(3)
  check($('textarea', panel()).value === '댓글 초안 유지', 'comment draft was lost on tab switch')
  click('댓글 남기기', panel())
  await until(() => tab(3).innerText.includes('1') && panel().innerText.includes('댓글 초안 유지'), 'comment count did not update')
  await useTab(0)
  const checkbox = $('input[type=checkbox]', rail); checkbox.click()
  await until(() => $('input[type=checkbox]', rail).checked && rail.innerText.includes('1 / 1'), 'checklist update did not reach summary')
  click('할 일 수정', panel())
  await until(() => $('.st-editor'), 'author could not edit')
  check($('.st-danger') && $('.st-options'), 'author lost delete or assignment controls')
  click('닫기', $('.st-editor'))
  await until(() => document.activeElement?.textContent === '할 일 정보', 'editor close did not focus visible overview')
  await ready('파일·결과 올리기')
  click('할 일 수정', panel())
  await until(() => $('.st-editor'), 'author could not reopen')
  await verifyAssignmentConflict()
  await editPlanAsAssignee()
  await editChecklistAsAssignee()
  const prior = event('attachment', { attachment_id: 'old', filename: '이전 발표 자료.png', content_type: 'image/png' })
  events.push(prior)
  for (const required of [true, false]) issues.push({ id: required ? 'required' : 'optional', required, status: 'open', revision: 1,
    source: prior, owner_id: 'worker', reviewer_id: 'reviewer', page: 1, region: '설문 표', requested_change: required ? '단위를 추가해 주세요.' : '색상도 바꿔 보면 좋아요.' })
  work.review_status = 'changes'
  view('worker')
  await ready('수정 파일 올리고 연결')
  const track = ['desktop/mobile layout and keyboard tabs', 'upload staging, checklist, and comment drafts',
    'restored title-only PATCH, assignment and title conflicts, selective recovery and no-op save',
    'assignee plan, timed dates, stages and revoked permissions', 'checklist add, edit, toggle, delete and stale guard']
  click('수정 파일 올리고 연결')
  const card = await until(() => $('[data-workflow=true]') && visible($('[data-workflow=true]')) && $('[data-workflow=true]'), 'primary did not open required card')
  check(card.contains(document.activeElement) && !card.querySelector('textarea'), 'card was not focused or has no new file but offers linking')
  check($('[aria-label="선택 수정 요청"]').textContent.includes('승인이나 제출을 막지 않아요'), 'optional advice is not distinguished')
  if (location.search.includes('capture=')) { document.title = 'CAPTURE'; return }
  chooseFile('수정 발표 자료.png')
  await until(() => button('이 파일을 팀에 올리기', card), 'inline staged file missing')
  click('이 파일을 팀에 올리기', card)
  const correction = await until(() => card.querySelector('textarea[name=location]'), 'uploaded revision did not open inline linking')
  correction.focus()
  fill(correction, '설문 표에 백분율 단위를 추가했어요.')
  await useTab(3); await useTab(2)
  check(correction.value.includes('백분율'), 'correction draft lost across tabs')
  click('고친 내용 제출하기', card)
  await until(() => issues[0].status === 'responded' && button('다시 검토 요청', card), 'same card did not offer re-review')
  await until(() => document.activeElement === button('다시 검토 요청', card), 'saving the correction did not focus step 3 in the same card').catch(error => {
    throw Error(error.message + ' (focus: ' + document.activeElement.tagName + ' ' + document.activeElement.id + ')')
  })
  click('다시 검토 요청', card)
  let form = await until(() => $('form.tp-result-compose', card), 're-review form not in same card')
  fill($('select', form), 'reviewer'); fill($('textarea', form), '단위 수정본을 검토해 주세요.')
  await until(() => button('검토 요청 보내기', form) && !button('검토 요청 보내기', form).disabled, 're-review remained blocked')
  await useTab(3)
  const original = events.findLast(row => row.kind === 'attachment')
  const replacement = event('attachment', { actor_id: 'owner', attachment_id: 'replacement', filename: original.filename, content_type: original.content_type })
  events.push(replacement)
  reload()
  await until(() => tab(1).innerText.includes('3'), 'replacement file did not reconcile while another tab was open')
  await useTab(2)
  check(button('검토 요청 보내기', form)?.disabled, 'same-name replacement silently became the re-review target')
  check($('textarea', form).value === '단위 수정본을 검토해 주세요.' && $('select', form).value === 'reviewer', 'review draft lost on target change')
  view('worker', 'return-to-draft')
  await until(() => !card.isConnected && tab(1)?.innerText.includes('3'), 'could not reopen task after material changed')
  await useTab(2)
  click('다시 검토 요청')
  form = await until(() => $('form.tp-result-compose', panel()), 'saved draft did not reopen')
  check(button('검토 요청 보내기', form)?.disabled && $('textarea', form).value === '단위 수정본을 검토해 주세요.', 'remount implicitly rebound or cleared the draft')
  click('최신 결과로 바꾸기', form)
  await until(() => form.innerText.includes('3번째 업로드') && !button('검토 요청 보내기', form)?.disabled, 'explicitly chosen replacement is not visible')
  click('검토 요청 보내기', form)
  await until(() => work.review_status === 'requested', 're-review was not sent')
  await until(() => document.activeElement.id.endsWith('-decision'), 're-review save did not focus the review status')
  track.push('single correction card: explicit upload → link material → request re-review')
  await until(() => !$('.st-checklist button') && $('.st-checklist input')?.disabled, 'checklist writable during active review')
  view('reviewer')
  await ready('승인 · 수정 요청')
  click('승인 · 수정 요청')
  await until(() => button('수정 요청 1개 남음 · 확인하기'), 'review guard missing')
  check(button('이 파일 승인')?.disabled, 'approval was available before resolving the correction')
  click('해결 처리')
  tab(3).focus(); await useTab(3)
  await until(() => issues[0].status === 'resolved' && !$('.tp-review button.st-primary').disabled, 'resolution did not reconcile while comments were open')
  check(document.activeElement === tab(3), 'successful save stole focus from the new tab')
  await useTab(2)
  await until(() => button('이 파일 승인') && !button('이 파일 승인').disabled, 'verified source not available for approval')
  click('이 파일 승인')
  await until(() => work.review_status === 'approved', 'approval was not saved')
  await until(() => document.activeElement.id.endsWith('-decision'), 'approval save did not focus the new review status')
  view('worker')
  await ready('완료로 바꾸기')
  click('완료로 바꾸기')
  await until(() => work.state === 'done' && !bannerButton() && $('.tp-task-state')?.textContent === '완료', 'completion did not hide next action')
  await until(() => document.activeElement === $('.tp-task-heading h2'), 'completion did not focus the task title')
  check(!$('.st-checklist button') && $('.st-checklist input').disabled, 'checklist writable on completed work')
  view('guest')
  await until(() => $('.tp-task-heading h2')?.textContent === work.title && $('[aria-label="진행 단계"]').innerText.includes('작성자와 담당자만'), 'guest role is not reflected')
  check(!button('할 일 수정') && $('.tp-detail-meta').innerText.includes('담당자 배정은 작성자만'), 'edit permission unclear')
  await useTab(1)
  check(!$('input[type=file]', panel()) && panel().innerText.includes('파일과 결과는 담당자와 작성자만'), 'guest upload permission unclear')
  reload()
  check(!$('.st-detail details') && document.documentElement.scrollWidth <= width, 'final layout overflow or extraneous disclosure')
  check(!errors.length, errors.join('; '))
  track.push('same-name review target changes require confirmation and preserve the draft',
    'focus restored after correction, re-review, approval and completion',
    'permissions, exact review payload, optional feedback, explicit completion')
  parent.report('PASS', JSON.stringify({ width, geometry, writes: writes.length, checkpoints: track }))
}
verify().catch(error => parent.report('FAIL', `${error.message}: ${errors.join('; ')} / ${document.body.innerText.slice(-360)}`))