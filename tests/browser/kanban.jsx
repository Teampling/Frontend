// node tests/browser/workspace.mjs kanban — in-memory project; never contacts an API.
import { createRoot } from 'react-dom/client'
import { replaceSession } from '../../src/api/client'
import { AppShell } from '../../src/app/AppShell'
import { ProjectPage } from '../../src/projects/ProjectPage'
import { teamDay } from '../../src/tasks/taskDates'
import '../../src/styles.css'

const width = innerWidth
const $ = selector => document.querySelector(selector)
const all = selector => Array.from(document.querySelectorAll(selector))
const check = (ok, why) => { if (!ok) throw Error(why) }
async function until(test, why) {
  for (let i = 0; i < 100; i++) {
    if (test()) return
    await new Promise(resolve => setTimeout(resolve, 20))
  }
  throw Error(why)
}
const root = createRoot($('#root'))
const me = { id: 'me', username: '지우' }
const peer = { id: 'peer', username: '현우' }
window.fixtureMember = { member: me }
replaceSession({ access_token: 'fixture' })
const project = { id: 'p', leader_id: me.id, name: '도시경관 조사', banner: 'fold', member_records: [me, peer], notices: [] }
const base = { author_id: peer.id, assignee_ids: [me.id], due: teamDay(), all_day: true }
let tasks = [
  { ...base, id: 'a', work_number: 12, title: '현장 사진 정리', detail: '장소별로 대표 사진을 두 장씩 골라 주세요.', status: '할 일',
    comment_count: 2, attachment_count: 3, checklist_done: 1, checklist_total: 4 },
  { ...base, id: 'b', work_number: 14, title: '인터뷰 질문 선정', status: '할 일', assignee_ids: [peer.id] },
  { ...base, id: 'c', work_number: 5, title: '설문 결과 시각화', status: '진행 중', review_status: 'changes', assignee_ids: [me.id, peer.id] },
  { ...base, id: 'd', work_number: 8, title: '발표 자료 검토', status: '진행 중', review_status: 'requested', reviewer_id: me.id, assignee_ids: [peer.id] },
  { ...base, id: 'e', work_number: 10, title: '지도 범례 확정', status: '진행 중', review_status: 'requested', reviewer_id: peer.id },
]
const moves = []
let release
let reloadGate
const errors = []
addEventListener('error', e => errors.push(e.message))
addEventListener('unhandledrejection', e => errors.push(String(e.reason)))
const ok = data => Response.json({ data })
window.fetch = async (url, init) => {
  const request = `${init?.method || 'GET'} ${url}`
  if (request === 'GET /api/project/p/coordination') return ok({ works: tasks, people: [], dependencies: [], requests: [], evidence: [], offline: [] })
  if (request === 'GET /api/notifications/count/unread') return ok({ count: 0 })
  if (request.startsWith('GET /api/notifications?')) return ok({ items: [], total: 0 })
  if (request === 'POST /api/project/p/work' && !tasks.length) {
    const input = JSON.parse(init.body)
    check(input.state === 'planned' && input.title === '첫 할 일', 'unexpected create payload')
    tasks = [{ ...input, id: 'first', author_id: me.id, status: '할 일', due: teamDay(input.end_date) }]
    return ok(tasks[0])
  }
  const match = request.match(/^PATCH \/api\/project\/p\/work\/([ae])$/)
  if (match) {
    const id = match[1]
    const patch = JSON.parse(init.body)
    moves.push({ id, ...patch })
    await new Promise(resolve => { release = resolve })
    const status = { doing: '진행 중', planned: '할 일' }[patch.state]
    tasks = tasks.map(task => task.id === id ? { ...task, ...patch, status } : task)
    return ok(tasks.find(task => task.id === id))
  }
  errors.push(request)
  throw Error(request)
}
async function render() {
  if (reloadGate) await reloadGate
  const current = { ...project, tasks }
  root.render(<AppShell active="projects" name={me.username} route="#project/p/work" projects={[current]}>
    <ProjectPage project={current} tab="work" tasks={{ data: tasks }} members={{ data: current.member_records }} notices={{ data: [] }} reload={render} />
  </AppShell>)
}
const lanes = () => all('[data-board-status]')
const tabs = () => all('.st-tabs button')
const fits = () => check(document.documentElement.scrollWidth <= document.documentElement.clientWidth &&
  all('.st-board, .st-card, .st-tabs button').every(el => el.scrollWidth <= el.clientWidth + 1), 'overflow')
const card = id => $(`.st-card a[href="#project/p/work/${id}"]`)?.closest('article')
const sendDrag = (el, type, dataTransfer, relatedTarget = null) => !el.dispatchEvent(
  new DragEvent(type, { bubbles: true, cancelable: true, dataTransfer, relatedTarget }))
async function verifyDrag() {
  const transfer = new DataTransfer()
  const [start, doing, review, done] = lanes()
  const source = card('a')
  check(source.querySelector('.st-grip')?.offsetWidth && !card('b').querySelector('.st-grip'), 'missing movable-only grip')
  const clear = () => !$('.st-card[data-dragging=true], [data-target=true], [data-accepts=true]')
  sendDrag(source, 'dragstart', transfer)
  await until(() => source.dataset.dragging === 'true', 'missing drag source feedback')
  check(transfer.getData('text/plain') === 'p/a' && getComputedStyle(source).opacity < 1, 'source identity and preview')
  check([doing, done].every(lane => lane.dataset.accepts === 'true') &&
    [start, review].every(lane => !sendDrag(lane, 'dragover', transfer)), 'invalid status target')
  check(sendDrag(doing, 'dragover', transfer), 'doing should accept drop')
  await until(() => doing.dataset.target === 'true' && doing.innerText.includes('여기에 놓기'), 'active drop hint')
  sendDrag(doing, 'dragleave', transfer, document.body)
  await until(() => doing.dataset.target === 'false', 'stuck drop highlight')
  sendDrag(source, 'dragend', transfer)
  await until(clear, 'cancelled drag cleanup')
  sendDrag(card('e'), 'dragstart', transfer)
  await until(() => start.dataset.accepts === 'true', 'non-final stage still allowed')
  check(!sendDrag(done, 'dragover', transfer), 'review cannot complete')
  sendDrag(done, 'drop', transfer)
  await until(clear, 'rejected drop cleanup')
}
async function verifyMoves() {
  const choose = (id, state) => {
    const picker = card(id).querySelector('select')
    check(picker.offsetHeight >= 44 && !picker.disabled, 'unusable picker')
    picker.focus()
    picker.value = state
    picker.dispatchEvent(new Event('change', { bubbles: true }))
  }
  if (width === 1440) {
    const transfer = new DataTransfer()
    sendDrag(card('a'), 'dragstart', transfer)
    await until(() => lanes()[1].dataset.accepts === 'true', 'accepts doing')
    sendDrag(lanes()[1], 'dragover', transfer)
    sendDrag(lanes()[1], 'drop', transfer)
  } else choose('a', '진행 중')
  await until(() => release && card('a').querySelector('select').disabled, 'pending move')
  check(card('a').ariaBusy === 'true' && !card('a').draggable && !$('.st-board [data-target=true]'), 'missing save feedback')
  const other = card('c')
  check(other.querySelector('select').disabled && !other.draggable && !other.querySelector('.st-grip') && other.ariaBusy !== 'true',
    'competing move controls should be locked without marking other cards busy')
  release()
  await until(() => lanes()[1].contains(card('a')) && document.activeElement === card('a').querySelector('a'), 'move focus')
  check(!other.querySelector('select').disabled && other.draggable, 'competing controls did not unlock')
  check(lanes()[1].offsetHeight && lanes()[1].querySelector('h2 small').textContent === '2', 'destination visible and counted')
  if (width !== 1440) {
    tabs()[2].click()
    await until(() => card('e').offsetHeight, 'review tab')
  }
  check(!card('d').draggable && !card('d').querySelector('select') && card('d').innerText.includes('검토하러 가기'), 'reviewer-only permissions')
  check(['c', 'e'].every(id => !card(id).querySelector('[value="완료"]')), 'no completion before approval')
  choose('e', '할 일')
  await until(() => moves.length === 2 && card('e').querySelector('select').disabled, 'stage change')
  const search = $('.st-tools [aria-label="할 일 검색"]')
  search.focus()
  release()
  await until(() => $('.st-tasks [role=status]')?.textContent.includes('검토 요청 유지'), 'review feedback')
  check(document.activeElement === search, 'late move stole focus from search')
  check(lanes()[2].contains(card('e')) && card('e').offsetHeight && card('e').querySelector('select').value === '할 일', 'review not retained')
  check(JSON.stringify(moves) === JSON.stringify([{ id: 'a', state: 'doing' }, { id: 'e', state: 'planned' }]), 'unexpected write: ' + JSON.stringify(moves))
  fits()
}
async function verifyRowMoves() {
  const view = name => all('.st-views button').find(button => button.textContent === name)
  const search = $('.st-tools [aria-label="할 일 검색"]')
  const link = () => $('.st-row a[href="#project/p/work/a"]')
  const picker = () => link()?.closest('article').querySelector('select')
  for (const name of ['목록', '달력']) {
    view(name).click()
    await until(() => view(name).ariaPressed === 'true' && picker(), `${name} task row`)
    for (const focus of ['before response', 'before frame', 'unchanged']) {
      const select = picker()
      const next = select.value === '진행 중' ? '할 일' : '진행 중'
      const count = moves.length
      select.focus()
      select.value = next
      select.dispatchEvent(new Event('change', { bubbles: true }))
      await until(() => moves.length === count + 1 && select.disabled, `${name} pending move`)
      check(all('.st-row select').every(el => el.disabled), `${name} competing picker`)
      // Hold the frame so focus can change after the PATCH and reload have finished.
      const frames = []
      const request = window.requestAnimationFrame
      window.requestAnimationFrame = callback => frames.push(callback)
      try {
        if (focus === 'before response') search.focus()
        release()
        await until(() => picker()?.value === next && !picker().disabled, `${name} updated status`)
        if (focus === 'before frame') search.focus()
      } finally {
        window.requestAnimationFrame = request
      }
      for (const frame of frames) frame(performance.now())
      check(document.activeElement === (focus === 'unchanged' ? link() : search), `${name} move focus: ${focus}`)
    }
  }
  view('보드').click()
  await until(() => card('a'), 'back to board')
}
async function verifyLaneSelection() {
  const original = tasks
  tasks = tasks.filter(task => task.status !== '할 일')
  await render()
  await until(() => !card('a'), 'no planned work')
  check(tabs()[1].ariaPressed === 'true' && card('c').offsetHeight, 'board opened on an empty lane')
  tabs()[0].click()
  await until(() => lanes()[0].offsetHeight, 'explicit empty lane should remain selectable')
  tasks = original
  await render()
  await until(() => card('a')?.offsetHeight, 'restored planned lane')
}
async function verifyEmptyBoard() {
  tasks = []
  await render()
  await until(() => !$('.st-card'), 'empty project')
  check(lanes().length === 4 && lanes().every(el => el.querySelector('h2 small').textContent === '0'), 'missing empty project lanes')
  check(lanes()[1].textContent.includes('진행 중으로') && lanes()[2].textContent.includes('상세에서 검토 요청') &&
    lanes()[3].textContent.includes('완료로'), 'missing lane-specific guidance')
  if (width !== 1440) {
    tabs()[0].click()
    await until(() => lanes()[0].offsetHeight, 'empty start lane')
  }
  const add = () => lanes()[0]?.querySelector('button')
  check(add()?.offsetHeight >= 44, 'no first task action')
  add().focus()
  add().click()
  await until(() => $('.st-editor header button'), 'create task')
  $('.st-editor header button').click()
  await until(() => add() && document.activeElement === add(), 'return to lane action')
  add().click()
  await until(() => $('.st-editor input[name=title]'), 'reopen editor')
  const title = $('.st-editor input[name=title]')
  Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set.call(title, '첫 할 일')
  title.dispatchEvent(new Event('input', { bubbles: true }))
  $('.st-editor .st-quick button').click()
  await until(() => $('.st-editor input[name=due]').value === teamDay(), 'set first deadline')
  let resume
  reloadGate = new Promise(resolve => { resume = resolve })
  $('.st-editor [type=submit]').click()
  await until(() => tasks.length === 1 && add(), 'editor closed before reload')
  const toolbar = $('.st-tools [aria-label="할 일 추가"]')
  resume()
  await until(() => card('first') && !add(), 'first task replaced the lane button')
  check(document.activeElement === toolbar, 'lost focus after saving from empty lane')
  fits()
}
async function verify() {
  await render()
  await until(() => $('.st-board') && all('.st-card').length === 5 && getComputedStyle($('.st-tasks')).containerName === 'tasks', 'project task board')
  await document.fonts.ready
  if (new URL(location.href).searchParams.has('capture')) return
  const colors = new Set(lanes().map(el => getComputedStyle(el).backgroundColor))
  check(colors.size === 4 && !colors.has('rgba(0, 0, 0, 0)'), 'missing distinct lane surfaces')
  check(lanes().map(el => el.querySelector('h2').textContent.trim()).join() === '시작 전 2,진행 중 1,검토 대기 2,완료 0', 'lane labels and counts')
  if (width === 1440) {
    check(new Set(lanes().map(el => el.getBoundingClientRect().top)).size === 1 && lanes().every(el => el.offsetHeight >= 200), 'four drop zones')
  } else {
    check(tabs().length === 4 && new Set(tabs().map(el => el.offsetTop)).size === 1 && tabs().every(el => el.offsetHeight >= 44), 'one row of lane tabs')
    check(lanes().filter(el => el.offsetHeight).length === 1, 'one active lane')
  }
  fits()
  if (width !== 1440) await verifyLaneSelection()
  const first = card('a')
  const select = first.querySelector('select')
  check(first.draggable && !card('b').draggable && !card('b').querySelector('select'), 'contributor controls')
  check(first.textContent.includes('#12') && first.querySelector('progress').value === 1 && first.querySelector('[aria-label="댓글 2건"]') &&
    first.querySelector('[aria-label="첨부 3건"]') && first.querySelector('time') && first.querySelector('.st-assignees').textContent.includes('지우'), 'metadata')
  check(width === 1440 || !first.querySelector('.st-grip')?.offsetWidth, 'grip in single-lane view')
  check(select.offsetHeight >= 44 && select.offsetWidth < first.offsetWidth * .4 && first.offsetHeight < 220,
    `oversized card ${first.offsetHeight}px / picker ${select.offsetWidth}px`)
  const resting = getComputedStyle(first).borderColor
  select.focus()
  check(document.activeElement === select && getComputedStyle(first).borderColor !== resting, 'missing focused card highlight')
  const rect = select.getBoundingClientRect()
  check(document.elementFromPoint(rect.x + rect.width / 2, rect.y + rect.height / 2) === select, 'link intercepted picker')
  if (width === 1440) await verifyDrag()
  await verifyMoves()
  await verifyRowMoves()
  await verifyEmptyBoard()
  check(!errors.length, errors.join(';'))
  parent.report('PASS', JSON.stringify({ width, surfaces: colors.size, move: width === 1440 ? 'drag' : 'picker', moves, empty: true }))
}
verify().catch(e => parent.report('FAIL', `${width}: ${e.message} ${errors.join(';')}`))
