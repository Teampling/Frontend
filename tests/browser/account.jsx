import { createRoot } from 'react-dom/client'
import { App } from '../../src/app/App'
import { sessionTokens } from '../../src/api/client'
import '../../src/styles.css'

const root = createRoot(document.querySelector('#root'))
const $ = selector => document.querySelector(selector)
const all = selector => [...document.querySelectorAll(selector)]
const button = text => all('button').find(el => el.textContent.trim() === text)
const pause = () => new Promise(resolve => setTimeout(resolve, 25))
const check = (ok, why) => { if (!ok) throw Error(why) }
async function until(test, why) {
  for (let i = 0; i < 100; i++) { if (test()) return; await pause() }
  throw Error(why)
}
const fits = where => check(document.documentElement.scrollWidth <= document.documentElement.clientWidth, where + ' overflow')
const errors = [], writes = [], lists = []
window.addEventListener('error', e => errors.push(e.message))
window.addEventListener('unhandledrejection', e => errors.push(String(e.reason)))
window.WebSocket = class { close() {} }
const member = { id: 'account-42', username: '지우', email: 'design-team-member@example.test' }
const replacement = { id: 'account-73', username: '유진', email: 'second@example.test' }
const loginPeer = new URL(location.href).searchParams.has('login')
// Same origin, independent providers and in-memory tokens, one mock refresh cookie.
const server = loginPeer ? parent : window
if (loginPeer) {
  window.addEventListener('storage', event => {
    if (event.key === 'teampling-logout-pending' && event.newValue) errors.push('peer received pending logout')
  })
  window.peerErrors = errors
}
let settings = { hidden_categories: [], unread_only: false, version: 0 }
const ok = data => Response.json({ data })
let reads = 0
let readFailure = false, writeFailure = false, holdRead, releaseRead, holdSave, releaseSave
const deletes = []
let deleteFailed = true, failLogout = false, logouts = 0, releaseDelete, reissues = 0
let deactivated = false, expiredPolls = 0
const expired = () => Response.json({}, { status: 401 })
window.fetch = async (url, init = {}) => {
  const method = init.method ?? 'GET'
  if (loginPeer && method === 'POST' && url === '/api/members/login') {
    if (init.credentials !== 'include' || init.body.get('username') !== replacement.email) errors.push('invalid peer login')
    server.replacementCookie = true
    return ok({ access_token: 'peer-test' })
  }
  if (method === 'POST' && url === '/api/members/reissue') {
    reissues++
    if (server.replacementCookie) return ok({ access_token: 'peer-test' })
    if (loginPeer) return expired()
    return deactivated ? expired() : ok({ access_token: 'local-test' })
  }
  if (method === 'POST' && url === '/api/members/logout') {
    if (sessionTokens() || init.credentials !== 'include') errors.push('local auth retained')
    logouts++
    if (server.replacementCookie) errors.push('logout with replacement cookie')
    return failLogout ? Response.json({}, { status: 503 }) : new Response(null, { status: 204 })
  }
  const token = loginPeer ? 'peer-test' : 'local-test'
  if (init.credentials !== 'include' || init.headers.get('Authorization') !== 'Bearer ' + token) errors.push('auth ' + url)
  if (method === 'DELETE' && url === '/api/members/account-42' && !init.body) {
    deletes.push(url)
    if (deleteFailed) return Response.json({}, { status: 503 })
    const response = ok(null)
    response.json = async () => {
      await new Promise(resolve => { releaseDelete = resolve })
      return { data: null }
    }
    return response
  }
  if (method === 'GET') {
    if (url === '/api/members/me') return ok(loginPeer ? replacement : member)
    if (url.startsWith('/api/project/me?')) return ok({ items: [], total: 0 })
    if (url === '/api/notifications/count/unread') {
      if (deactivated) { expiredPolls++; return expired() }
      return ok({ count: 2 })
    }
    if (url.startsWith('/api/notifications?')) {
      lists.push(url)
      const items = [
        { notification_id: 'a', event_type: 'notice_created', title: '숨긴 공지', is_read: false },
        { notification_id: 'b', event_type: 'work_updated', title: '수정한 과제', is_read: false },
        { notification_id: 'c', event_type: 'project_updated', title: '읽은 변경', is_read: true },
      ].filter(item => !item.is_read || !url.includes('unread_only=true'))
      return ok({ items, size: 30, total: items.length })
    }
    if (url === '/api/members/me/settings') {
      reads++
      check(init.cache === 'no-store', 'uncached settings')
      if (readFailure) throw Error('offline')
      const snapshot = settings
      if (holdRead) {
        holdRead = false
        const failLate = await new Promise(resolve => { releaseRead = resolve })
        if (failLate) throw Error('late network failure')
      }
      return ok(snapshot)
    }
  }
  if (method === 'PUT' && url === '/api/members/me/settings') {
    const body = JSON.parse(init.body)
    writes.push(body)
    if (writeFailure) throw Error('offline')
    if (body.version !== settings.version) return Response.json({}, { status: 409 })
    if (holdSave) await new Promise(resolve => { releaseSave = resolve })
    settings = { ...body, version: body.version + 1 }
    return ok(settings)
  }
  errors.push(method + ' ' + url)
  return Response.json({}, { status: 500 })
}
const notice = () => $('input[value=notice]')
const unread = () => $('input[name=unread_only]')
const save = () => button('설정 저장')
function type(input, value) {
  Object.getOwnPropertyDescriptor(Object.getPrototypeOf(input), 'value').set.call(input, value)
  input.dispatchEvent(new Event('input', { bubbles: true }))
}
const dialog = () => $('dialog[open]')
const confirm = () => button('탈퇴 확정')
const input = () => $('dialog[open] input[type=text]')
const consent = () => $('dialog[open] input[type=checkbox]')
async function withdraw() {
  const start = button('회원 탈퇴')
  check(start && start.offsetHeight >= 44, 'withdrawal missing')
  const open = async () => {
    start.focus(); start.click(); await until(input, 'withdrawal dialog')
    check(dialog().contains(document.activeElement) && dialog().textContent.includes(member.email) &&
      dialog().textContent.includes('비활성화') && dialog().textContent.includes('남을 수 있어요'), 'focus and consequences')
    check(dialog().scrollWidth <= dialog().clientWidth && dialog().getBoundingClientRect().width <= innerWidth, 'dialog overflow')
    check(confirm().disabled && !consent().checked && !input().value, 'safe default')
  }
  await open()
  type(input(), '회원 탈퇴'); await pause(); check(confirm().disabled, 'acknowledgement required')
  type(input(), '탈퇴'); consent().click(); await pause()
  check(confirm().disabled, 'exact phrase required'); confirm().click()
  button('취소').click(); await until(() => !dialog() && document.activeElement === start, 'cancel focus')
  check(!deletes.length && !logouts, 'no destructive writes on invalid/cancel')
  await open()
  type(input(), '회원 탈퇴'); consent().click(); await until(() => !confirm().disabled, 'confirm enabled')
  confirm().click(); await until(() => $('dialog[open] [role=alert]'), 'delete error')
  check(deletes.length === 1 && !logouts && sessionTokens() && !confirm().disabled, 'failed deletion keeps account')
  const peer = document.createElement('iframe')
  peer.hidden = true; peer.src = '/?inner=1&peer=1#account/settings'; document.body.append(peer)
  await until(() => peer.contentDocument.querySelector('input[name=unread_only]'), 'second signed-in context')
  deleteFailed = false; failLogout = true
  confirm().click(); await until(() => releaseDelete, 'queued deletion')
  check($('dialog[open] button:disabled') && button('취소').disabled && !logouts, 'pending state')
  const initialReissues = reissues
  deactivated = true
  window.dispatchEvent(new Event('online'))
  await until(() => expiredPolls && reissues > initialReissues, 'poll and reissue both rejected')
  await pause()
  check(dialog() && sessionTokens() && !logouts, 'automatic expiry preempted pending withdrawal')
  releaseDelete()
  await until(() => button('로그아웃 다시 시도') && !sessionTokens() && !notice(), 'failed logout is locked')
  check(document.body.textContent.includes('회원 탈퇴가 완료됐어요.'), 'withdrawal confirmation despite expired poll')
  await until(() => !peer.contentDocument.querySelector('input[name=unread_only]') &&
    peer.contentDocument.querySelector('[role=alert]'), 'peer signed out')
  check(deletes.length === 2 && logouts === 1 && !location.hash, 'exact member, no duplicate and clear route')
  const before = reissues
  root.render(<App key="logged-out" />); await pause()
  check(!sessionTokens() && before === reissues && button('로그아웃 다시 시도'), 'no cookie reissue while locked')
  failLogout = false; button('로그아웃 다시 시도').click()
  await until(() => $('.landing-header') && peer.contentDocument.querySelector('.landing-header') &&
    !button('로그아웃 다시 시도'), 'logout success across contexts')
  check(!localStorage.getItem('teampling-logout-pending') && logouts === 2 && deletes.length === 2, 'no delete on logout retry')
  peer.remove()

  history.replaceState(null, '', '#account/settings')
  releaseDelete = null
  deactivated = false
  root.render(<App key="direct-success" />)
  await until(() => notice() && sessionTokens(), 'fresh signed-in fixture')
  button('회원 탈퇴').click(); await until(input, 'dialog again')
  type(input(), '회원 탈퇴'); consent().click(); await until(() => !confirm().disabled, 'direct confirm')
  confirm().click(); confirm().click(); await until(() => releaseDelete, 'direct success')
  releaseDelete()
  await until(() => $('.landing-header') && document.body.textContent.includes('회원 탈퇴가 완료됐어요.'), 'direct logout confirmation')
  check(!location.hash && !sessionTokens() && logouts === 3 && deletes.length === 3, 'one delete and 204 logout')
}

async function staleWithdrawal(fullStorage) {
  // The DELETE headers have arrived, but its JSON is still pending. The poll's
  // failed reissue cannot tell us about a *later* sign-in in a second context.
  const beforeDelete = deletes.length
  server.replacementCookie = false
  deactivated = false
  history.replaceState(null, '', '#account/settings')
  releaseDelete = null
  root.render(<App key={'stale-withdrawal-' + fullStorage} />)
  await until(() => notice() && sessionTokens(), 'A restored for pending withdrawal')
  button('회원 탈퇴').click(); await until(input, 'pending dialog')
  type(input(), '회원 탈퇴'); consent().click(); await until(() => !confirm().disabled, 'pending confirm')
  confirm().click(); await until(() => releaseDelete, 'A reading DELETE body')
  const beforePoll = reissues, beforeLogout = logouts
  deactivated = true; failLogout = true
  window.dispatchEvent(new Event('online'))
  await until(() => reissues > beforePoll, 'A reissue rejected')
  await pause()
  check(dialog() && sessionTokens(), 'A expiry deferred before peer login')
  const other = document.createElement('iframe')
  other.hidden = true; other.src = '/?inner=1&peer=1&login=1#account'; document.body.append(other)
  const inPeer = selector => other.contentDocument.querySelector(selector)
  await until(() => inPeer('.landing-login'), 'B initially anonymous')
  inPeer('.landing-login').click(); await until(() => inPeer('input[name=email]'), 'B login form')
  type(inPeer('input[name=email]'), replacement.email); type(inPeer('input[name=password]'), 'fixture-only')
  const signedIn = () => inPeer('input[name=username]')?.value === replacement.username
  const storage = other.contentWindow.Storage.prototype
  const setItem = storage.setItem
  try {
    if (fullStorage) storage.setItem = () => { throw new DOMException('full', 'QuotaExceededError') }
    await pause(); inPeer('form').requestSubmit()
    await until(signedIn, 'B signed in before A DELETE body')
  } finally { storage.setItem = setItem }
  check(server.replacementCookie && logouts === beforeLogout, 'B owns the shared cookie')
  await until(() => !sessionTokens() && !notice(), 'peer login must retire A before DELETE finishes, quota=' + fullStorage)
  releaseDelete()
  await pause()
  check(logouts === beforeLogout && !localStorage.getItem('teampling-logout-pending'), 'stale DELETE initiated shared logout')
  check(signedIn() && !other.contentWindow.peerErrors.length, 'B must stay signed in without a logout signal')
  check(!button('로그아웃 다시 시도') && !document.body.textContent.includes('회원 탈퇴가 완료됐어요.'), 'A confirmed stale withdrawal')
  const oldProfile = inPeer('input[name=username]')
  other.contentWindow.location.reload()
  await until(() => inPeer('input[name=username]') !== oldProfile && signedIn(), 'B can restore after reload')
  check(!other.contentWindow.peerErrors.length && deletes.length === beforeDelete + 1 && reissues === beforePoll + 1, 'unexpected retry or replay')
  other.remove()
}
async function verify() {
  history.replaceState(null, '', '#account')
  root.render(<App />)
  await until(() => $('[name=username]') && $('.notification-badge'), 'profile')
  check(sessionTokens() && !reads && !errors.length, 'bootstrap')
  const tab = $('nav a[href="#account/settings"]')
  check(tab?.textContent === '설정' && tab.offsetHeight >= 44, 'settings tab missing')
  check($('a[href="#account/portfolio"]').textContent.includes('포트폴리오 만들기'), 'portfolio link')
  tab.click()
  await until(() => save() && notice(), 'settings editor')
  check($('a[href="#account/settings"][aria-current=page]') && !$('[name=username]'), 'selected tab')
  check(all('input[name=category]').length === 7 && notice().checked && !unread().checked && save().disabled, 'defaults')
  fits('settings')
  if (new URL(location.href).searchParams.has('capture')) return
  notice().click(); unread().click(); await pause(); save().click()
  await until(() => writes.length && save()?.disabled && $('main [role=status]')?.textContent.includes('저장'), 'save')
  check(Object.keys(writes[0]).sort().join() === 'hidden_categories,unread_only,version' && writes[0].version === 0 &&
    writes[0].hidden_categories.join() === 'notice' && writes[0].unread_only === true, 'settings payload')
  const old = notice()
  root.render(<App key="again" />)
  await until(() => notice() && !old.isConnected && reads >= 2, 'remount')
  check(!notice().checked && unread().checked && save().disabled, 'persisted')
  const bell = () => $('.notification-toggle')
  const list = () => $('.notification-list')?.textContent
  bell().click()
  await until(() => list()?.includes('수정한 과제'), 'notification list')
  check(lists.length === 1 && lists[0].includes('unread_only=true') && !list().includes('숨긴 공지') &&
    !list().includes('읽은 변경') && button('안 읽음').ariaPressed === 'true', 'saved filters on first request')
  check(bell().ariaLabel === '알림, 읽지 않은 알림 2개' && $('.notification-badge').textContent === '2', 'independent badge')
  check(!$('.notification-panel input') && $('.notification-panel a[href="#account/settings"]'), 'popup settings link')
  button('전체').click(); await until(() => list()?.includes('읽은 변경'), 'temporary all filter')
  $('.notification-close').click(); await until(() => !$('.notification-panel'), 'close popup')
  bell().click(); await until(() => list()?.includes('수정한 과제') && button('안 읽음').ariaPressed === 'true', 'default on reopen')
  check(!list().includes('읽은 변경'), 'reopened list')
  $('.notification-panel a[href="#account/settings"]').click()
  await until(() => !$('.notification-panel'), 'popup closes on same route')
  readFailure = true
  root.render(<App key="offline" />)
  const reload = () => button('설정 다시 불러오기')
  await until(() => reload() && $('main [role=alert]'), 'load error and retry')
  check(!notice() && !save(), 'no writes against fallback')
  readFailure = false; reload().click()
  await until(() => notice() && !$('main [role=alert]'), 'read retry')
  writeFailure = true; notice().click(); await pause(); save().click()
  await until(() => $('main [role=alert]') && !save().disabled, 'failed save remains editable')
  check(notice().checked && settings.hidden_categories.join() === 'notice', 'save failure retained draft')
  let prompts = 0
  window.confirm = () => { prompts++; return false }
  $('main nav a[href="#account"]').click()
  await until(() => prompts && location.hash === '#account/settings', 'settings navigation guard')
  writeFailure = false
  settings = { hidden_categories: ['project'], unread_only: false, version: 2 }
  save().click()
  await until(() => reload() && save().disabled && $('main [role=alert]')?.textContent.includes('변경'), '409 conflict')
  check(writes.length === 3 && writes[2].version === 1 && notice().checked && unread().checked, 'no auto-overwrite')
  reload().click(); await until(() => !unread().checked && !$('input[value=project]').checked && !reload(), 'explicit reload')
  holdRead = true; window.dispatchEvent(new Event('focus'))
  await until(() => releaseRead, 'revalidation')
  unread().click(); await pause(); save().click()
  await until(() => settings.version === 3 && save()?.disabled, 'retry with new version')
  releaseRead(); await pause()
  check(unread().checked && writes.length === 4, 'late read cannot undo save')
  releaseRead = null; holdRead = true; window.dispatchEvent(new Event('focus'))
  await until(() => releaseRead, 'second revalidation')
  unread().click(); await pause(); save().click()
  await until(() => settings.version === 4 && save()?.disabled, 'save while offline read pending')
  releaseRead(true); await pause()
  check(!$('main [role=alert]'), 'late read failure cannot mask save')
  settings = { hidden_categories: ['notice'], unread_only: true, version: 5 }
  window.dispatchEvent(new Event('focus'))
  await until(() => !notice().checked && $('input[value=project]').checked, 'peer tab update')
  notice().click(); await pause()
  settings = { hidden_categories: [], unread_only: false, version: 6 }
  window.dispatchEvent(new Event('focus'))
  await until(() => reload() && save().disabled, 'peer tab conflict')
  check(unread().checked, 'dirty form survives background read')
  reload().click(); await until(() => !unread().checked && !reload(), 'recover after peer change')
  const legacy = 'teampling-notification-hidden-categories-'
  localStorage.setItem(legacy + 'other', '["notice"]')
  localStorage.setItem(legacy + member.id, '["work","invalid","work",123]')
  settings = { hidden_categories: [], unread_only: false, version: 0 }
  const previous = notice()
  root.render(<App key="legacy" />)
  await until(() => notice() && !previous.isConnected, 'legacy mount')
  check(notice().checked && !$('input[value=work]').checked && !save().disabled && writes.length === 5, 'member-only import without silent write')
  holdSave = true
  save().click(); await until(() => releaseSave && button('저장 중')?.disabled, 'saving legacy')
  releaseRead = null; holdRead = true; window.dispatchEvent(new Event('focus'))
  await until(() => releaseRead, 'focus read started during PUT')
  releaseSave(); holdSave = false; releaseSave = null
  const saved = () => $('main [role=status]')?.textContent.includes('알림 설정을 저장했어요.')
  await until(() => writes.length === 6 && save()?.disabled && saved(), 'save legacy')
  releaseRead(true); await pause()
  check(saved() && !reload() && !$('main [role=alert]'), 'failed focus read during PUT masked confirmed save')
  check(writes[5].hidden_categories.join() === 'work' && !localStorage.getItem(legacy + member.id) &&
    localStorage.getItem(legacy + 'other'), 'deduplicate and clear only own legacy key')
  $('main nav a[href="#account"]').click(); await until(() => $('[name=username]'), 'back to profile')
  readFailure = true; bell().click()
  await until(() => $('.notification-panel [role=alert] button'), 'popup settings retry')
  readFailure = false; $('.notification-panel [role=alert] button').click()
  await until(() => list()?.includes('숨긴 공지') && !list().includes('수정한 과제'), 'popup recovered')
  $('.notification-panel a[href="#account/settings"]').click()
  await until(() => notice() && !$('.notification-panel'), 'popup deep link')
  holdSave = true
  notice().click(); await pause(); save().click()
  await until(() => releaseSave && button('저장 중')?.disabled, 'pending settings write')
  window.confirm = () => true
  $('main nav a[href="#account"]').click(); await until(() => $('[name=username]'), 'leave pending editor')
  $('main nav a[href="#account/settings"]').click(); await until(() => notice()?.checked, 'return before save response')
  releaseSave()
  await until(() => !notice().checked, 'remounted editor missed write completion')
  check(writes.length === 7 && save().disabled, 'single write after leaving editor')
  await withdraw()
  await staleWithdrawal(false)
  await staleWithdrawal(true)
  check(!errors.length, errors.join(';'))
  parent.report('PASS', JSON.stringify({ width: innerWidth, reads, puts: writes.length, deletes: deletes.length, logouts }))
}
if (new URL(location.href).searchParams.has('peer')) root.render(<App />)
else verify().catch(e => parent.report('FAIL', `${e.message} ${errors.join(';')}`))
