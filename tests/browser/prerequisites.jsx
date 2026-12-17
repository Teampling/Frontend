import { createRoot } from 'react-dom/client'
import { TaskEditor } from '../../src/tasks/TaskEditor'
import { LeaderDependencies } from '../../src/coordination/Prerequisites'
import '../../src/styles.css'

const $ = selector => document.querySelector(selector)
const root = createRoot($('#root'))
const width = Number(new URL(location.href).searchParams.get('width'))
const pause = ms => new Promise(resolve => setTimeout(resolve, ms))
const check = (ok, message) => { if (!ok) throw Error(message) }
async function until(test, message) {
  for (let i = 0; i < 100; i++) { if (test()) return; await pause(15) }
  throw Error(message)
}
const button = text => [...document.querySelectorAll('button')].find(el => el.textContent === text && !el.disabled)
const choice = id => $(`.tp-prerequisite-picker input[value="${id}"]`)
function fill(el, value) {
  Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set.call(el, value)
  el.dispatchEvent(new Event('input', { bubbles: true }))
}
function fits() {
  check(innerWidth === width && document.documentElement.scrollWidth <= document.documentElement.clientWidth, 'horizontal overflow')
  const picker = $('.tp-prerequisite-picker')
  check(picker.scrollWidth <= picker.clientWidth && picker.querySelector('label').getClientRects().length, 'picker clipped or hidden')
}
const actor = window.fixtureMember = { member: { id: 'author' } }
const date = '2026-12-16T00:00:00+09:00'
const work = { id: 'w', title: '발표 준비', project_id: 'p', author_id: 'author', assignee_ids: ['worker'], state: 'doing',
  all_day: true, start_date: date, end_date: date, detail: '', can_edit_dependencies: true }
const task = { ...work, status: '진행 중', start_date: date.slice(0, 10), due: date.slice(0, 10) }
const project = { id: 'p', name: '발표', leader_id: 'lead', tasks: [task], member_records: ['author', 'worker', 'lead'].map(id => ({ id, username: id })) }
const snapshot = { works: [work, ...['first', 'other', 'next', 'later', 'silent'].map(id => ({ ...work, id,
  title: id === 'first' ? '원고' + 'A'.repeat(100) : id, state: id === 'first' ? 'done' : 'planned' }))],
  dependencies: [{ work_id: 'w', upstream_id: 'first' }, { work_id: 'next', upstream_id: 'w' }, { work_id: 'later', upstream_id: 'next' }],
  people: [{ id: 'worker', name: '지우' }] }
const writes = [], errors = []
let saved = 0, mounts = 0, failOnce = true
addEventListener('error', e => errors.push(e.message))
addEventListener('unhandledrejection', e => errors.push(String(e.reason)))
console.error = (...args) => errors.push(args.join(' '))
window.fetch = async (url, init) => {
  const method = init.method ?? 'GET'
  const body = init.body && JSON.parse(init.body)
  const path = url.replace(/^\/api\/project\/p\//, '')
  await pause(10)
  if (method === 'GET' && path === 'coordination') return Response.json({ data: snapshot })
  if (method === 'GET' && path === 'work/w') return Response.json({ data: work })
  writes.push({ action: method + ' ' + path, body })
  if (method === 'PATCH' && path === 'work/w') {
    Object.assign(work, body)
    return Response.json({ data: work })
  }
  if (method === 'POST' && path === 'work') {
    const created = { ...work, ...body, id: 'created' }
    snapshot.works.push(created)
    return Response.json({ data: created })
  }
  const [, work_id, upstream_id] = path.match(/^coordination\/dependencies\/(\w+)\/(\w+)$/) ?? []
  if (work_id && ['PUT', 'DELETE'].includes(method)) {
    if (upstream_id === 'other' && failOnce) {
      failOnce = false
      return Response.json({}, { status: 409 })
    }
    if (method === 'PUT') snapshot.dependencies.push({ work_id, upstream_id })
    else snapshot.dependencies = snapshot.dependencies.filter(item => item.work_id !== work_id || item.upstream_id !== upstream_id)
    return Response.json({ data: null })
  }
  errors.push(method + ' ' + url)
  throw Error('unmapped route')
}
const render = element => root.render(<main key={++mounts} className="studio"><div className="st-detail">{element}</div></main>)
const editor = task => render(<TaskEditor project={project} task={task} onClose={() => {}} onSaved={async () => { saved++ }} />)
async function openPicker() {
  const summary = [...document.querySelectorAll('summary')].find(el => el.textContent.includes('먼저 끝낼 일'))
  check(summary, 'missing prerequisite selector')
  if (!summary.parentElement.open) summary.click()
  await until(() => choice('first'), 'options missing')
  fits()
}
const actions = () => writes.map(({ action }) => action).join(',')
async function run() {
  editor()
  await until(() => $('input[name=title]'), 'new task not mounted')
  fill($('input[name=title]'), '홍보 영상')
  button('오늘').click()
  await openPicker()
  check(choice('first').closest('label').textContent.includes('완료'), 'completed candidate missing')
  choice('first').click()
  choice('other').click()
  await pause(20)
  check(!writes.length && choice('first').checked && choice('other').checked, 'premature write or lost choice')
  button('저장').click()
  await until(() => $('[role=alert]'), 'partial failure absent')
  check(!saved && document.body.textContent.includes('순환') && button('연결 다시 저장'), 'missing cycle recovery')
  const previous = $('main')
  editor()
  await until(() => previous !== $('main') && button('연결 다시 저장') && choice('other'), 'lost partial save on remount')
  check(!$('input[name=title]') && choice('other').checked && choice('first').checked, 'lost saved task or pending change')
  choice('other').click()
  choice('next').click()
  await pause(20)
  button('연결 다시 저장').click()
  await until(() => saved === 1, 'create retry failed')
  check(actions() === 'POST work,PUT coordination/dependencies/created/first,PUT coordination/dependencies/created/other,PUT coordination/dependencies/created/next', actions())
  check(writes[0].body.title === '홍보 영상' && !('dependencies' in writes[0].body), 'invalid create payload')

  actor.member.id = 'worker'
  editor(task)
  await until(() => $('input[name=title]')?.value === task.title, 'assignee editor missing')
  await openPicker()
  check(!choice('w') && choice('first').checked && choice('later').disabled && choice('next').disabled, 'wrong candidates')
  check(!button('나에게 배정') && !$('button.st-danger'), 'assignee gained extra permissions')
  choice('first').click()
  choice('other').click()
  snapshot.dependencies.push({ work_id: 'w', upstream_id: 'silent' })
  work.title = '다른 팀원이 바꾼 제목'
  await pause(20)
  button('저장').click()
  await until(() => saved === 2, 'dependency-only edit failed')
  check(writes.length === 6 && actions().endsWith('PUT coordination/dependencies/w/other,DELETE coordination/dependencies/w/first'), actions())
  check(snapshot.dependencies.some(edge => edge.upstream_id === 'silent'), 'deleted unrelated link')

  const prev = $('main')
  editor(task)
  await until(() => prev !== $('main') && $('input[name=title]')?.value === work.title, 'no fresh work')
  await openPicker()
  choice('other').click()
  work.assignee_ids = []
  await pause(20)
  button('저장').click()
  await until(() => document.body.textContent.includes('수정 권한이 바뀌었어요'), 'assignee preflight lost')
  check(saved === 2 && writes.length === 6, 'write after revocation')

  actor.member.id = 'lead'
  const old = $('main')
  editor(task)
  await until(() => old !== $('main') && $('button') && !$('input[name=title]') && !$('form'), 'leader got full editor')
  const leader = () => render(<section className="tp-task-activity"><LeaderDependencies project={project} taskId="w" /></section>)
  leader()
  await until(() => $('.tp-prerequisite-picker'), 'missing leader controls')
  check(!$('.st-detail details'), 'leader detail must not gain nested disclosures')
  button('먼저 끝낼 일 변경').click()
  await until(() => choice('first'), 'no leader options')
  fits()
  check(!$('input[name=title]') && !button('할 일 수정') && choice('other').checked, 'leader got full edit')
  choice('other').click()
  await until(() => button('연결 저장'), 'no save for leader')
  button('연결 저장').click()
  await until(() => document.body.textContent.includes('연결을 저장했어요'), 'leader save failed')
  check(writes.length === 7 && actions().endsWith('DELETE coordination/dependencies/w/other'), actions())
  actor.member.id = 'viewer'
  leader()
  await until(() => !$('.tp-prerequisite-picker'), 'viewer got leader controls')

  actor.member.id = 'author'
  sessionStorage.setItem('teampling-navigation-plan-author/p/w/', JSON.stringify({
    title: '이전 초안', detail: '', start: task.start_date, due: task.due, ids: [], allDay: true,
  }))
  editor({ ...task, title: work.title, assignee_ids: [] })
  await until(() => button('초안 제목 유지'), 'legacy draft lost')
  await openPicker()
  fill($('.tp-prerequisite-picker input[type=search]'), '원고')
  await until(() => !choice('other'), 'search did not filter')
  choice('first').click()
  button('초안 제목 유지').click()
  await until(() => button('저장'), 'legacy conflict did not resolve')
  work.detail = '동료가 수정한 내용'
  button('저장').click()
  await until(() => saved === 3, 'author edit failed')
  check(writes.length === 9 && actions().endsWith('PATCH work/w,PUT coordination/dependencies/w/first'), actions())
  check(JSON.stringify(writes[7].body) === JSON.stringify({ title: '이전 초안' }), 'overwrote unrelated fields')

  const beforeRefresh = $('main')
  editor({ ...task, title: work.title, assignee_ids: [] })
  await until(() => beforeRefresh !== $('main') && $('textarea')?.value === work.detail, 'work not refreshed')
  await openPicker()
  choice('other').click()
  snapshot.works = snapshot.works.filter(row => row.id !== 'other')
  window.dispatchEvent(new Event('teampling:activity'))
  await until(() => !choice('other'), 'refresh missed deleted choice')
  check(button('삭제된 할 일 선택 해제'), 'stale choice impossible to remove')
  button('삭제된 할 일 선택 해제').click()
  await pause(20)
  button('저장').click()
  await until(() => saved === 4, 'removing stale choice blocked save')
  check(writes.length === 9, 'wrote deleted choice')
  check(!errors.length, errors.join('; '))
  return { width, saved, writes: actions() }
}
run().then(result => parent.report('PASS', JSON.stringify(result)), error => parent.report('FAIL', [error, ...errors, actions()].join(' ')))