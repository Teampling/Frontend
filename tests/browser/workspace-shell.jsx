import { createRoot } from 'react-dom/client'
import { AppShell } from '../../src/app/AppShell'
import { HomeDashboard } from '../../src/app/HomeDashboard'
import { TaskDetail } from '../../src/tasks/TaskDetail'
import { ProfilePage } from '../../src/profile/ProfilePage'
import { replaceSession } from '../../src/api/client'
import { teamDay } from '../../src/tasks/taskDates'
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
  if (url === '/api/coordination/inbox') return ok([])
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
  const days = all('.week-strip button')
  const colors = () => [0, 6].map(i => getComputedStyle(days[i]).color)
  const stats = {width, arrows, rows, colors: colors()}
  await until(() => $('.studio-brand img')?.naturalWidth, 'brand image')
  check($('.desk-title > span').getClientRects().length, 'month hidden')
  if (new URL(location.href).searchParams.has('capture')) { render('account');return }
  check(arrows.join() === '-1,1', 'geometry '+JSON.stringify(stats))
  check(nav.length === 5 && rows === 1, 'nav '+JSON.stringify(stats))
  if (width <= 800) check(nav.every(link => link.offsetHeight >= 44 && link.scrollWidth <= link.clientWidth &&
    link.getBoundingClientRect().bottom <= innerHeight), 'nav target')
  const weekend = () => {
    const [[r,g,b], [rr,gg,bb]] = colors().map(c => c.match(/\d+/g).map(Number))
    check(r > g && r > b && bb > rr && bb > gg, 'weekend '+colors())
  }
  check(all('.review-inbox span').every(el => el.scrollWidth <= el.clientWidth + 1), 'clipped review')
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
