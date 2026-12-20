import { createRoot } from 'react-dom/client'
import { AppShell } from '../../src/app/AppShell'
import { HomeDashboard } from '../../src/app/HomeDashboard'
import { TaskDetail } from '../../src/tasks/TaskDetail'
import { ProfilePage } from '../../src/profile/ProfilePage'
import { replaceSession } from '../../src/api/client'
import { teamDay } from '../../src/tasks/taskDates'
import { formatDayLabel, shiftDay } from '../../src/shared/dates'
import '../../src/styles.css'

const width = innerWidth
const root = createRoot(document.querySelector('#root'))
const $ = selector => document.querySelector(selector)
const all = selector => Array.from(document.querySelectorAll(selector))
const button = text => all('button').find(el => el.textContent.trim() === text)
const pause = () => new Promise(resolve => setTimeout(resolve, 30))
const check = (ok, why) => { if (!ok) throw Error(why) }
async function until(test, why) {
  for (let i = 0; i < 100; i++) { if (test()) return; await pause() }
  throw Error(why)
}
const user = { id: 'me', username: '지우', organization: '시각디자인학과', email: 'member@example.test', detail: '발표와 자료 디자인' }
const project = { id: 'p', name: '도시경관 조사', due: '2026-12-30', tasks: [], member_records: [user], leader_id: 'me' }
const task = { id: 'w', work_number: 1, title: '발표 자료', detail: '그래프 정리', author_id: user.id,
  start_date: teamDay(), end_date: teamDay(), due: teamDay(), all_day: true, assignee_ids: [user.id], state: 'doing', status: '진행 중' }
const auth = window.fixtureMember = { member: user, refresh: async () => {}, logout: () => {} }
replaceSession({ access_token: 'local' })
const mine = [1, 2].map(n => ({ project, task: { id: 'w'+n, title: n === 1 ? '현장 사진 확인' : '분석 결과 읽기', due: teamDay(),
  status: '진행 중', review_status: 'requested', reviewer_id: 'me', assignee_ids: ['peer'] } }))
for (const [offset, title] of [[-1, '현장 답사 기록'], [0, '발표 자료 정리'], [1, '보고서 교정'], [8, '보고서 제출']]) {
  const due = shiftDay(teamDay(), offset)
  mine.push({ project, task: { ...task, title, id: 'due'+offset, due, start_date: due, end_date: due } })
}
const request = { project_id: project.id, project_name: project.name, work_id: 'w', work_title: task.title,
  kind: 'help', status: 'pending', sender_name: '민서', assignee_names: ['민서'] }
const inbox = [
  { ...request, id: 'accepted', work_id: 'map', work_title: '조사 지도 완성', status: 'accepted' },
  { ...request, id: 'help' },
  { ...request, id: 'transfer', work_id: 'report', work_title: '최종 보고서 제출', sender_name: '서윤', kind: 'transfer' },
  { ...request, id: 'outside', project_id: 'other' },
]
const errors = [], writes = []
window.addEventListener('error', e => errors.push(e.message))
window.addEventListener('unhandledrejection', e => errors.push(String(e.reason)))
const ok = data => Response.json({ data })
window.fetch = async (url, init) => {
  if (url === '/api/project/p/work/w') return ok(task)
  if (url === '/api/project/p/work/w/activity') return ok({ events: [], checklist: [] })
  if (url === '/api/project/p/work/w/revisions') return ok([])
  if (url === '/api/project/p/submission') return ok({ plan: null, checks: [] })
  if (url === '/api/project/p/coordination') return ok({ works: [task], people: [{ id: 'me', name: user.username }],
    requests: [], dependencies: [], evidence: [], offline: [] })
  if (url === '/api/coordination/inbox') return ok(inbox)
  if (url === '/api/notifications/count/unread') return ok({count: 0})
  if (url.startsWith('/api/notifications?')) return ok({items: [], total: 0})
  if (url === '/api/public/contact') return ok({email: 'guide@example.test'})
  if (url === '/api/members/me' && init.method === 'PATCH') {
    writes.push(init.body.get('username'));return ok(user)
  }
  errors.push('unexpected '+url);throw Error('unexpected path')
}
const render = active => root.render(<AppShell active={active} name={user.username} route={'#'+active} projects={[project]}>
  {active === 'account' ? <><h1>내 정보</h1><ProfilePage projects={[project]} /></> : <HomeDashboard memberId="me" projects={[project]}
    today={teamDay()} mine={mine} notices={[]} reload={async () => {}} />}
</AppShell>)
const fits = where => check(document.documentElement.scrollWidth <= document.documentElement.clientWidth, where+' overflow')
function direction(button) {
  const path = button.querySelector('path'), matrix = path.getScreenCTM()
  const x = fraction => path.getPointAtLength(path.getTotalLength() * fraction).matrixTransform(matrix).x
  return Math.sign(x(.5) - x(0))
}
async function verify() {
  render('home')
  await until(() => $('.week-strip') && getComputedStyle($('.week-strip')).display === 'grid', 'home')
  const prev = $('.desk-title [aria-label="이전 주"]'), next = $('.desk-title [aria-label="다음 주"]')
  const arrows = [direction(prev), direction(next)]
  const nav = all('.mobile-nav a')
  const rows = new Set(nav.map(el => el.getBoundingClientRect().top)).size
  const colors = () => [0, 6].map(i => getComputedStyle(all('.week-strip button')[i]).color)
  const stats = {width, arrows, rows, colors: colors()}
  await until(() => $('.studio-brand img')?.naturalWidth, 'brand image')
  check($('.desk-title > span').getClientRects().length, 'month hidden')
  if (new URL(location.href).searchParams.has('capture')) { render('account');return }
  await until(() => $('#personal-request-help') && $('#personal-help-accepted'), 'home inbox')
  const pending = $('.desk [aria-label="받은 요청함"]'), accepted = $('.desk [aria-label="도와주기로 한 일"]')
  check(pending.innerText.includes('답할 요청 2개') && !$('#personal-request-outside'), 'pending scope')
  for (const [id, hash, ...labels] of [
    ['personal-request-help', '#project/p/work/w/help', '민서', '도움 요청', task.title, '답하기'],
    ['personal-request-transfer', '#project/p/work/report/transfer', '서윤', '담당 변경 요청', '최종 보고서 제출', '답하기'],
    ['personal-help-accepted', '#project/p/work/map', '민서', '조사 지도 완성', '할 일 보기'],
  ]) {
    const link = $('#'+id)
    check(link.hash === hash && link.offsetHeight >= 44 && [project.name, ...labels].every(text => link.innerText.includes(text)), id+' context/action')
  }
  check(accepted.innerText.includes('수락 1개') && accepted.innerText.includes('담당자는 민서님 그대로예요') && !accepted.innerText.includes('답하기'), 'accepted help')
  check(pending.getBoundingClientRect().top <= accepted.getBoundingClientRect().top &&
    (width < 800 || pending.getBoundingClientRect().right <= accepted.getBoundingClientRect().left), 'pending priority')
  fits('inbox')
  const longTitle = '보고서최종본'.repeat(30)
  Object.assign(inbox[2], { work_title: longTitle, sender_name: 'Sender'.repeat(8), project_name: 'Project'.repeat(12) })
  window.dispatchEvent(new Event('teampling:activity'))
  const requestLink = $('#personal-request-transfer')
  await until(() => requestLink.textContent.includes(longTitle), 'long request refresh')
  const title = requestLink.querySelector('strong')
  check(title.offsetHeight <= 2 * parseFloat(getComputedStyle(title).lineHeight) + 1 && title.title === longTitle, 'bounded title preview with full title')
  check(requestLink.innerText.includes('답하기') && requestLink.innerText.includes(inbox[2].sender_name) && requestLink.innerText.includes(inbox[2].project_name), 'lost request details')
  check([...requestLink.children].every(child => child.scrollWidth <= child.clientWidth + 1), 'inbox row overflow')
  fits('long request')
  stats.inbox = true
  check(arrows.join() === '-1,1', 'geometry '+JSON.stringify(stats))
  check(nav.length === 5 && rows === 1, 'nav '+JSON.stringify(stats))
  if (width <= 800) check(nav.every(link => link.offsetHeight >= 44 && link.scrollWidth <= link.clientWidth &&
    link.getBoundingClientRect().bottom <= innerHeight), 'nav target')
  const weekend = () => {
    const [[r,g,b], [rr,gg,bb]] = colors().map(c => c.match(/\d+/g).map(Number))
    check(r > g && r > b && bb > rr && bb > gg, 'weekend '+colors())
  }
  check(all('.review-inbox span').every(el => el.scrollWidth <= el.clientWidth + 1), 'clipped review')
  const checkSchedule = (start, ids) => {
    const date = shiftDay(teamDay(), start)
    const heading = $('.desk-columns section .desk-heading h2')
    check(heading.offsetHeight <= parseFloat(getComputedStyle(heading).lineHeight) + 1, 'broken date heading '+width)
    const later = $('.desk-heading.next')
    check(later.innerText.includes(formatDayLabel(date, date.slice(0, 4) !== teamDay().slice(0, 4))+'부터'), 'wrong deadline start')
    check(later.querySelector('a').offsetHeight >= 44 && $('.desk-filter select').offsetHeight >= 44, 'date actions')
    check(all('.desk-task').map(link => link.hash.split('/').at(-1)).join() === ids, 'schedule order')
    check(all('.desk-task strong').every(title => title.getClientRects().length === 1), 'squeezed task title')
    fits('deadline groups')
  }
  checkSchedule(1, 'due0,due-1,due1,due8')
  next.click(); await until(() => !$('.week-strip [aria-current=date]'), 'future week')
  checkSchedule(8, 'due-1,due0,due1,due8')
  prev.click(); await until(() => $('.week-strip [aria-current=date]'), 'current week')
  prev.click(); await until(() => !$('.week-strip [aria-current=date]'), 'past week')
  checkSchedule(0, 'due-1,due0,due1,due8')
  button('오늘').click(); await until(() => $('.week-strip [aria-current=date]'), 'current week')
  stats.deadlineRanges = true
  const days = all('.week-strip button')
  weekend(); days[6].click(); await until(() => days[6].ariaPressed === 'true', 'Saturday'); weekend()
  days[0].click(); await until(() => days[0].matches('[aria-pressed=true]'), 'Sunday'); weekend()
  const initial = days[0].ariaLabel
  prev.click();await until(() => $('.week-strip button').ariaLabel !== initial, 'previous week')
  next.click();await until(() => $('.week-strip button').ariaLabel === initial, 'next week')
  if (!button('오늘')) {
    // Week navigation remounts the day buttons; click a live day other than today.
    $('.week-strip button:not([aria-current=date])').click()
    await until(() => button('오늘'), 'today button')
  }
  button('오늘').click();await until(() => $('.week-strip [aria-current=date]').ariaPressed === 'true', 'today')
  check(all('.review-inbox').length === 2 && all('.review-inbox').every(el => el.getClientRects().length), 'hidden reviews')
  fits('home')
  if (width <= 800) {
    root.render(<AppShell active="projects" name={user.username} route="#project/p/work/w" projects={[project]}>
      <TaskDetail project={{ ...project, tasks: [task] }} taskId="w" reload={async () => {}} />
    </AppShell>)
    await until(() => $('.tp-next-action button') && $('.tp-coordination .tp-coord-section'), 'task actions')
    const privacyTrigger = $('.workspace-footer [data-open-privacy]')
    privacyTrigger.focus()
    window.scrollTo(0, document.documentElement.scrollHeight); await pause()
    check(document.activeElement === privacyTrigger && privacyTrigger.getBoundingClientRect().bottom <=
      $('.tp-next-action').getBoundingClientRect().top, 'footer under task action')
    fits('task footer')
  }
  button('맨 위로').focus(); button('맨 위로').click(); check(document.activeElement === $('main'), 'top focus')
  render('account');await until(() => $('[name=username]'), 'profile');fits('profile')
  const username = $('[name=username]')
  function type(value) {
    Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set.call(username,value)
    username.dispatchEvent(new Event('input',{ bubbles:true }))
  }
  const file = $('[name=profile_file]')
  const transfer = new DataTransfer()
  const canvas = document.createElement('canvas')
  transfer.items.add(new File([await new Promise(done => canvas.toBlob(done))], '프로필.png', {type:'image/png'}))
  file.files = transfer.files;file.dispatchEvent(new Event('change',{bubbles:true}))
  await until(() => $('.profile-photo img')?.naturalWidth, 'photo preview')
  button('선택한 사진 취소').focus(); button('선택한 사진 취소').click();await until(() => !$('.profile-photo img') && button('저장').disabled, 'photo undo')
  check(document.activeElement === button('사진 변경'), 'lost photo focus')
  type('새 이름');await until(() => !button('저장').disabled, 'dirty')
  button('변경 취소').click();await until(() => username.value === user.username && button('저장').disabled, 'undo')
  type('수정한 이름'); await pause();button('저장').click();await until(() => button('저장')?.disabled && writes.length, 'save')
  type('다른 이름');await pause();button('변경 취소').click();await until(() => username.value === '수정한 이름', 'post-save undo')
  button('문의하기').focus();await until(() => $('.workspace-footer a[href^="mailto:guide@example.test"]'), 'footer contact')
  check(document.activeElement === $('.workspace-footer a[href^="mailto:guide@example.test"]'), 'footer contact focus')
  const deleteGuide = button('계정 삭제 방법 보기')
  deleteGuide.focus();deleteGuide.click();await until(() => $('.privacy-dialog[open] a[href^="mailto:"]'), 'privacy')
  check($('.privacy-dialog[open]').contains(document.activeElement), 'guide focus')
  $('.privacy-dialog[open] button[aria-label="닫기"]').click();await until(() => !$('.privacy-dialog[open]'), 'privacy close')
  check(document.activeElement === deleteGuide, 'privacy focus return')
  fits('privacy');check(writes.length === 1 && writes[0] === '수정한 이름' && !errors.length, errors.join(';'))
  parent.report('PASS', JSON.stringify({...stats, profile:true, guide:true}))
}
verify().catch(e => parent.report('FAIL', `${e.message} ${errors.join(';')}`))
