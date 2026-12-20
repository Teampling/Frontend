import { createRoot } from 'react-dom/client'
import { AppShell } from '../../src/app/AppShell'
import { HomeDashboard } from '../../src/app/HomeDashboard'
import { replaceSession } from '../../src/api/client'
import { teamDay } from '../../src/tasks/taskDates'
import '../../src/styles.css'

const width = innerWidth
const capture = new URL(location.href).searchParams.has('capture')
const root = createRoot(document.querySelector('#root'))
const $ = selector => document.querySelector(selector)
const all = selector => [...document.querySelectorAll(selector)]
const check = (ok, message) => { if (!ok) throw Error(message) }
async function until(test, message) {
  for (let i = 0; i < 100; i++) {
    if (test()) return
    await new Promise(resolve => setTimeout(resolve, 20))
  }
  throw Error(message)
}
const errors = []
window.addEventListener('error', event => errors.push(event.message))
window.addEventListener('unhandledrejection', event => errors.push(String(event.reason)))
console.error = (...args) => errors.push(args.join(' '))
window.fixtureMember = { member: { id: 'me', username: '지우' } }
replaceSession({ access_token: 'local' })
localStorage.setItem('teampling-recent-me', JSON.stringify(['library']))
const projects = [
  { id: 'city', name: '도시경관 조사', description: '골목길 사진과 주민 인터뷰 정리', favorite: true },
  { id: 'library', name: '작은 도서관', description: '독서 모임 포스터 제작' },
  { id: 'film', name: '졸업 전시', description: '상영작 소개 영상 편집' },
  { id: 'lab', name: '사용자 경험 연구' },
].map(project => ({ ...project, tasks: [], member_records: [], due: '2027-02-15' }))
const responses = new Map([
  ['/api/coordination/inbox', []],
  ['/api/notifications/count/unread', { count: 104 }],
  ['/api/members/me/settings', { hidden_categories: [], unread_only: false, version: 1 }],
  ['/api/notifications?page=1&size=30', { items: [], page: 1, size: 30, total: 0 }],
])
window.fetch = async (url, { method = 'GET' } = {}) => {
  if (method === 'GET' && responses.has(url)) return Response.json({ data: responses.get(url) })
  errors.push(`${method} ${url}`)
  throw Error('Unexpected request')
}
function render({ photo = '', route = '#home', rows = projects } = {}) {
  root.render(<AppShell name="지우" photo={photo} active="home" route={route} projects={rows}>
    <HomeDashboard memberId="me" projects={rows} mine={[]} today={teamDay()} notices={[]} />
  </AppShell>)
}
function key(key, options = {}) {
  return document.activeElement.dispatchEvent(new KeyboardEvent('keydown', { key, bubbles: true, cancelable: true, ...options }))
}
function type(value) {
  const input = $('.jump input')
  Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set.call(input, value)
  input.dispatchEvent(new Event('input', { bubbles: true }))
}
async function keyboard(trigger) {
  const dialog = $('dialog.jump'), input = dialog.querySelector('input')
  const modal = $('.privacy-dialog')
  modal.showModal()
  for (const modifier of [{ ctrlKey: true }, { metaKey: true }]) {
    key('k', modifier)
    check(!dialog.open && modal.contains(document.activeElement), 'search must not cover an open modal')
  }
  modal.close()
  trigger.focus(); trigger.click()
  check(dialog.open && document.activeElement === input, 'initial search focus')
  const results = all('.jump-group a')
  check(results.map(link => link.hash).join() === projects.map(p => `#project/${p.id}/overview`).join(), 'ranked project links')
  key('ArrowDown')
  check(document.activeElement === results[0], 'down to first result')
  key('ArrowDown')
  check(document.activeElement === results[1], 'down across groups')
  key('ArrowUp'); key('ArrowUp')
  check(document.activeElement === input, 'up to search')
  key('ArrowUp')
  check(document.activeElement === results.at(-1), 'up to last result')
  key('ArrowDown')
  check(document.activeElement === input, 'down to search')
  type('도서관 포스터')
  await until(() => all('.jump-group a').length === 1, 'filter')
  check(all('.jump-group a').length === 1 && $('.jump-group a').hash === '#project/library/overview', 'name and description match')
  for (const name of ['Enter', 'Escape', 'ArrowDown']) key(name, { isComposing: true })
  check(dialog.open && document.activeElement === input && !location.hash, 'Korean composition interrupted')
  key('Escape')
  check(!dialog.open && document.activeElement === trigger, 'return to search trigger')
  const origin = $('.topbar-profile')
  origin.focus()
  for (const [name, options] of [['k', { ctrlKey: true }], ['k', { metaKey: true }], ['f', {}]]) {
    key(name, options)
    await until(() => !input.value, 'query reset')
    check(dialog.open && document.activeElement === input && input.value === '', name + ' shortcut')
    check(key('f'), 'F hijacked typing')
    key('Escape')
    check(!dialog.open && document.activeElement === origin, 'shortcut focus restoration')
  }
  key('f'); type('도서관 포스터')
  await until(() => all('.jump-group a').length === 1, 'filtered results')
  key('Enter')
  check(!dialog.open && location.hash === '#project/library/overview', 'Enter opens filtered result')
}
async function layout(trigger) {
  trigger.focus(); trigger.click()
  const dialog = $('dialog.jump'), input = dialog.querySelector('input')
  check(dialog.open && document.activeElement === input, 'open to inspect geometry')
  const title = dialog.querySelector('h2')
  check(title?.innerText === '프로젝트 검색' && title.offsetHeight && $('.jump-search svg'), 'visible search heading and field icon')
  const link = $('.jump-group a'), name = link.querySelector('strong'), description = link.querySelector('small')
  check(name?.textContent === projects[0].name && description.textContent === projects[0].description &&
    name.getBoundingClientRect().bottom <= description.getBoundingClientRect().top &&
    parseFloat(getComputedStyle(name).fontSize) > parseFloat(getComputedStyle(description).fontSize), 'project name above description')
  check(all('.jump-group').map(group => group.ariaLabel).join() === '고정 프로젝트,최근 프로젝트,다른 프로젝트', 'group labels')
  const close = $('.jump [aria-label="닫기"]')
  check(close?.offsetHeight >= 44 && close.offsetWidth >= 44 && input.offsetHeight >= 44 &&
    all('.jump-group a').every(a => a.offsetHeight >= 44), 'touch targets')
  if (width === 1440) check($('.jump').innerText.includes('Enter') && $('.jump').innerText.includes('Esc'), 'desktop key hints')
  if (capture) return
  const rows = [...projects, ...Array.from({ length: 25 }, (_, i) => ({ ...projects[0], favorite: false,
    id: 'long-' + i, name: 'Project'.repeat(18) + i, description: '협업'.repeat(80) }))]
  render({ rows })
  await until(() => all('.jump-group a').length === rows.length, 'long results')
  const list = $('.jump-results'), box = dialog.getBoundingClientRect(), fieldTop = input.getBoundingClientRect().top
  check(box.top >= 0 && box.bottom <= innerHeight && box.left >= 0 && box.right <= width &&
    [document.documentElement, dialog, list].every(el => el.scrollWidth <= el.clientWidth), 'horizontal overflow')
  check(list.scrollHeight > list.clientHeight && dialog.scrollHeight <= dialog.clientHeight, 'results scroll separately')
  key('ArrowUp')
  const last = all('.jump-group a').at(-1)
  check(document.activeElement === last && list.scrollTop > 0 && last.getBoundingClientRect().bottom <= list.getBoundingClientRect().bottom + 1 &&
    fieldTop === input.getBoundingClientRect().top, 'focused result visible without moving search')
  key('Escape'); trigger.click()
  check(list.scrollTop === 0, 'stale scroll on reopen')
  close.click()
  check(!dialog.open && document.activeElement === trigger, 'close button focus')
}
async function verify() {
  render()
  await until(() => $('.notification-badge') && $('.studio-brand img')?.naturalWidth, 'shell or unread count missing')
  await document.fonts.ready
  const trigger = $('.jump-trigger'), bell = $('.notification-toggle'), profile = $('.topbar-profile')
  const badge = $('.notification-badge')
  check(badge.textContent === '99+' && badge.ariaHidden === 'true' && bell.ariaLabel === '알림, 읽지 않은 알림 104개', 'badge semantics')
  check(trigger.ariaLabel === '프로젝트 검색' && profile.ariaLabel === '지우님 내 정보' && profile.hash === '#account', 'action names')
  const actions = [trigger, bell, profile]
  trigger.focus()
  let edge = $('.studio-brand').getBoundingClientRect().right
  for (const action of actions) {
    const box = action.getBoundingClientRect(), icon = action.querySelector('svg').getBoundingClientRect()
    check(box.width >= 44 && box.height >= 44 && box.left >= edge && box.right <= width, 'action bounds: ' + action.className)
    check(icon.width >= 20 && icon.height >= 20, 'small icon: ' + action.className)
    edge = box.right
  }
  check(badge.getBoundingClientRect().right <= profile.getBoundingClientRect().left, 'badge over profile')
  check(document.documentElement.scrollWidth <= document.documentElement.clientWidth, 'header overflow')
  check(!trigger.innerText.trim() && !profile.innerText.trim() && bell.innerText.trim() === '99+', 'icon-only actions at every width')
  check(actions.every(action => action.title && action.ariaLabel), 'tooltips and accessible labels')
  await layout(trigger)
  if (capture) return
  render()
  await until(() => all('.jump-group a').length === projects.length, 'restore short list')
  const originalIcon = profile.querySelector('svg')
  render({ photo: 'data:image/png,invalid' })
  await until(() => !profile.querySelector('img') && profile.querySelector('svg') && !profile.querySelector('svg').isSameNode(originalIcon), 'broken photo fallback')
  render({ photo: '/mark.svg' })
  await until(() => profile.querySelector('img')?.naturalWidth, 'replacement photo')
  check(getComputedStyle(profile.querySelector('img')).objectFit === 'cover', 'photo distorted')
  render()
  await until(() => profile.querySelector('svg'), 'missing photo fallback')
  bell.click()
  await until(() => bell.ariaExpanded === 'true' && $('.notification-settings') && !$('.notification-list [role=alert]') &&
    $('.notification-list').textContent.includes('알림이 없어요'), 'notification settings/list')
  $('.notification-close').click()
  await until(() => bell.ariaExpanded === 'false' && document.activeElement === bell, 'notification focus')
  await keyboard(trigger)
  check(!errors.length, errors.join(';'))
  parent.report('PASS', JSON.stringify({ width, topbar: true, keyboard: true, layout: true, errors }))
}
verify().catch(error => parent.report('FAIL', `${error.message} ${errors.join(';')}`))
