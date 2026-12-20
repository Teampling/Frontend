import { createRoot } from 'react-dom/client'
import { replaceSession } from '../../src/api/client'
import { TaskDetail } from '../../src/tasks/TaskDetail'
import { useHashRoute } from '../../src/app/useHashRoute'
import { PersonalInbox } from '../../src/coordination/PersonalInbox'
import { RequestDestination } from '../../src/coordination/RequestDestination'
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
replaceSession({ access_token: 'fixture' })
const width = Number(new URL(location.href).searchParams.get('width'))
const start = '2026-12-16T11:00:00+09:00'
const work = { id: 'w', work_number: 19, title: '발표 자료 최종 검토', detail: '발표 자료에서 설문 결과 표와 출처를 확인해요.', author_id: 'owner',
  assignee_ids: ['worker'], reviewer_id: 'reviewer', state: 'doing', review_status: null, all_day: true, start_date: start, end_date: start }
const people = [['owner', '지우'], ['worker', '태민'], ['reviewer', '서윤'], ['guest', '민서']].map(([id, username]) => ({ id, username }))
const project = { id: 'p', name: '발표', leader_id: 'owner', member_records: people,
  tasks: [{ ...work, status: '진행 중', due: '2026-12-16' }] }
const requests = [{ id: 'unrelated', kind: 'help', work_id: 'other', sender_id: 'owner', recipient_id: 'worker', status: 'pending', remaining: '다른 일의 비공개 요청' }]
const extra = ['pending', 'accepted'].flatMap(status => Array.from({ length: 5 }, (_, i) => ({
  id: `${status}-${i}`, kind: 'help', status, project_id: 'p', project_name: '발표', work_id: 'w',
  work_title: `자료 확인 ${i + 1}`, sender_name: '태민', assignee_names: ['태민'],
})))
const ok = data => Response.json({ data })
let failed = false
window.fetch = async (url, init) => {
  const path = new URL(url, location.href).pathname.replace(/^\/api(\/project\/p)?/, '')
  if (!init.method || init.method === 'GET') {
    if (path === '/work/w') return ok(work)
    if (path === '/submission') return ok({ plan: null, checks: [] })
    if (path === '/work/w/activity') return ok({ events: [], checklist: [] })
    if (path === '/work/w/revisions') return ok([])
    if (path === '/coordination/inbox') return ok([...extra, ...requests.filter(r => r.recipient_id === member.member.id && r.status === 'pending')
      .map(r => ({ ...r, project_id: 'p', project_name: '발표', work_title: work.title, sender_name: '태민', assignee_names: ['태민'] }))])
    if (path === '/coordination') return failed ? Response.json({}, { status: 403 }) : ok({ people: people.map(p => ({ id: p.id, name: p.username })),
      works: [work], dependencies: [], evidence: [], requests, offline: [] })
  }
  const data = JSON.parse(init.body || '{}')
  if (init.method === 'POST' && path === '/coordination/requests') {
    writes.push(data)
    requests.push({ ...data, id: 'r' + writes.length, sender_id: member.member.id, status: 'pending' })
    return ok({})
  }
  if (init.method === 'PATCH' && path === '/coordination/requests/r1') {
    writes.push(data)
    requests[1].status = 'accepted'
    return ok({})
  }
  errors.push(path); throw Error('unexpected API ' + path)
}
const root = createRoot($('#root'))
const noop = async () => {}
function View() {
  const { page, tab, detail, subdetail, heading, rememberLink, returnTo } = useHashRoute()
  return <div className="studio"><main>
    <h1 ref={heading} tabIndex={-1}>발표</h1>
    {page === 'tasks' ? <PersonalInbox projects={[project]} onOpen={rememberLink} /> : tab === 'requests'
      ? <RequestDestination projectId="p" memberId={member.member.id} requestId={detail} onOpen={rememberLink} reload={noop} />
      : <TaskDetail key={subdetail} project={project} taskId={detail} focusId={subdetail} returnTo={returnTo} reload={noop} />}
  </main></div>
}
function open(role, hash) {
  member.member.id = role
  history.replaceState(null, '', hash)
  root.render(<View key={role + hash} />)
}
const fits = () => check(document.documentElement.scrollWidth <= document.documentElement.clientWidth, 'overflow')
const compose = () => $('#coordination-compose')
async function verify() {
  check(width === innerWidth, 'viewport')
  open('worker', '#project/p/work/w')
  await until(() => button('새 요청 보내기'), 'request action')
  check(!document.body.innerText.includes('다른 일의 비공개 요청'), 'unrelated note')
  click('새 요청 보내기')
  await until(compose, 'composer')
  const recipient = () => compose().querySelectorAll('select')[1]
  fill(recipient(), 'reviewer')
  await until(() => $('textarea[name=remaining]'), 'help body')
  fill($('textarea[name=remaining]'), '표를 확인해 주세요')
  fits(); click('도움 요청 보내기')
  await until(() => $('#coordination-r1') && !button('새 요청 닫기').disabled, 'outgoing request')
  check(writes[0].work_id === 'w' && writes[0].recipient_id === 'reviewer' && writes[0].kind === 'help', 'wrong target')
  fill($('select', compose()), 'transfer')
  await until(() => recipient()?.value === '', 'clear peer')
  fill(recipient(), 'guest')
  await until(() => $('[name=progress]'), 'transfer body')
  for (const [name, text] of Object.entries({ progress: '초안', working_material: '발표.pdf', next_availability: '내일', remaining: '발표' })) fill($(`[name=${name}]`, compose()), text)
  fits(); click('담당 변경 요청 보내기')
  await until(() => $('#coordination-r2'), 'outgoing transfer')
  check(writes[1].kind === 'transfer' && writes[1].work_id === 'w' && writes[1].recipient_id === 'guest', 'wrong transfer')
  open('reviewer', '#tasks')
  const section = title => $(`.tp-personal-inbox section[aria-label="${title}"]`)
  const pending = await until(() => section('받은 요청함'), 'pending section')
  const accepted = section('도와주기로 한 일')
  const count = node => node.querySelectorAll('li').length
  const more = node => $('button[aria-expanded]', node)
  check(count(pending) === 3 && count(accepted) === 3 && !$('#personal-request-r1'), 'three per section')
  check(pending.innerText.includes('답할 요청 6개') && accepted.innerText.includes('수락 5개'), 'totals')
  fits()
  if (new URL(location.href).searchParams.has('capture')) return
  more(accepted).focus()
  more(accepted).click()
  await until(() => count(accepted) === 5 && more(accepted).ariaExpanded === 'true', 'show accepted')
  check(document.activeElement === $('#personal-help-accepted-3'), 'focus first newly shown link')
  check(count(pending) === 3 && $('#personal-help-accepted-4').hash === '#project/p/work/w', 'independent help links')
  more(accepted).click()
  await until(() => count(accepted) === 3 && more(accepted).ariaExpanded === 'false', 'collapse')
  more(pending).click()
  const link = await until(() => $('#personal-request-r1'), 'inbox')
  link.click()
  await until(() => document.activeElement?.id === 'coordination-r1', 'no focused request')
  check(!$('#coordination-r2') && !document.body.innerText.includes('다른 일의 비공개 요청'), 'bystander request')
  $('.st-back').click()
  await until(() => document.activeElement?.id === 'personal-request-r1', 'inbox return focus')
  $('#personal-request-r1').click()
  await until(() => button('수락'), 'missing decision')
  history.back()
  await until(() => document.activeElement?.id === 'personal-request-r1', 'browser back focus')
  location.hash = '#project/p/requests/r1'
  await until(() => location.hash === '#project/p/work/w/r1' && document.activeElement?.id === 'coordination-r1', 'notification resolver')
  click('수락'); await until(() => $('#coordination-r1')?.innerText.includes('수락') && !button('수락'), 'decision failed')
  check(writes.length === 3 && writes[2].action === 'accept', 'wrong decision')
  fits(); failed = true; window.dispatchEvent(new Event('teampling:activity'))
  await until(() => !$('#coordination-r1') && button('다시 불러오기'), 'denied read left private notes')
  check(!errors.length, errors.join(';'))
  parent.report('PASS', JSON.stringify({ width, sent: ['help','transfer'], decision: writes[2].action, inbox: true, focus: true, denial: true }))
}
verify().catch(e => parent.report('FAIL', `${e.message}; ${errors.join(', ')} / ${document.body.innerText.slice(-260)}`))
