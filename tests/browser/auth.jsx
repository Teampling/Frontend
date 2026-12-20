import { createRoot } from 'react-dom/client'
import { AuthProvider, useAuth } from '../../src/app/AuthProvider'
import { AuthPage } from '../../src/app/AuthPage'
import { apiRequest, sessionTokens } from '../../src/api/client'
import '../../src/styles.css'

const width = innerWidth
const root = createRoot(document.querySelector('#root'))
const $ = selector => document.querySelector(selector)
const all = selector => Array.from(document.querySelectorAll(selector))
const button = text => all('button').find(el => el.textContent.trim() === text)
const pause = (ms = 25) => new Promise(resolve => setTimeout(resolve, ms))
const check = (ok, why) => { if (!ok) throw Error(why) }
async function until(test, why) {
  for (let i = 0; i < 160; i++) { if (test()) return; await pause(20) }
  throw Error(why)
}

const user = { id: 'me', username: '정욱', email: 'member@example.test' }
const errors = [], requests = [], storageWrites = []
const nativeSetItem = Storage.prototype.setItem
Storage.prototype.setItem = function (key, value) {
  if (this !== localStorage || !(key === 'teampling-login-change' && /^[a-f0-9-]{36}$/.test(value) ||
    key === 'teampling-logout-pending' && value === '1')) errors.push('unexpected auth storage write')
  storageWrites.push(key)
  return nativeSetItem.call(this, key, value)
}

let accessToken = 'token-1'
let cookieValid = false
let reissues = 0
let logouts = 0
let failLogout = false
let failProfile = false
let holdProfile
const ok = data => Response.json({ data })
window.fetch = async (url, init = {}) => {
  const request = { url, method: init.method ?? 'GET', credentials: init.credentials, auth: new Headers(init.headers).get('Authorization'), body: init.body }
  requests.push(request)
  if (url === '/api/members/reissue' && request.method === 'POST') {
    reissues++
    if (!request.credentials || request.body !== undefined) errors.push('reissue ' + JSON.stringify(request))
    if (!cookieValid) return Response.json({ code: 'AUTH_401' }, { status: 401 })
    return ok({ access_token: accessToken })
  }
  if (url === '/api/members/login' && request.method === 'POST') {
    if (request.credentials !== 'include') errors.push('login credentials')
    cookieValid = true
    return ok({ access_token: accessToken })
  }
  if (url === '/api/members/logout' && request.method === 'POST') {
    logouts++
    if (request.credentials !== 'include') errors.push('logout credentials')
    if (failLogout) return Response.json({}, { status: 503 })
    cookieValid = false
    return new Response(null, { status: 204 })
  }
  if (url === '/api/members/me') {
    if (request.credentials !== 'include') errors.push('me credentials')
    if (holdProfile) await holdProfile
    if (request.auth !== 'Bearer ' + accessToken) return Response.json({ code: 'AUTH_401' }, { status: 401 })
    if (failProfile) { await pause(); return Response.json({}, { status: 503 }) }
    return ok(user)
  }
  if (url === '/api/public/contact') {
    if (request.credentials !== 'include') errors.push('contact credentials')
    return ok({ email: 'guide@example.test' })
  }
  errors.push('unexpected ' + request.method + ' ' + url)
  return Response.json({}, { status: 500 })
}

function SignedIn() {
  const auth = useAuth()
  return <div className="studio"><main>
    <h1 id="signed-in">{auth.member.username} 님, 로그인됐어요</h1>
    <button type="button" onClick={() => void auth.logout()}>로그아웃</button>
  </main></div>
}
function Shell() {
  const auth = useAuth()
  if (auth.loading) return <main><p role="status">로그인 상태를 확인하는 중이에요.</p></main>
  return auth.member ? <SignedIn /> : <AuthPage />
}

const fits = where => check(document.documentElement.scrollWidth <= document.documentElement.clientWidth, where + ' overflow')
function type(input, value) {
  Object.getOwnPropertyDescriptor(Object.getPrototypeOf(input), 'value').set.call(input, value)
  input.dispatchEvent(new Event('input', { bubbles: true }))
}
function settleFooter(where) {
  const footer = $('.workspace-footer')
  check(footer, where + ' footer missing')
  check(!document.querySelector('details'), where + ' details accordion present')
  check(!$('.public-guide'), where + ' old public guide present')
  check(footer.querySelector('.workspace-footer-brand .studio-brand'), where + ' footer brand')
  check(footer.querySelector('.workspace-footer-meta')?.textContent.includes('© 2026 Teampling'), where + ' footer meta')
  check(footer.querySelector('[data-open-privacy]') && footer.querySelector('.workspace-footer-links'), where + ' footer links')
  check(getComputedStyle(footer.querySelector('.studio-brand')).marginBottom === '0px', where + ' brand margin')
  fits(where + ' footer')
}
function settleLanding() {
  check($('.landing-header') && $('.landing-header .landing-brand') && $('.landing-header .landing-actions'), 'landing header missing')
  check($('.landing-main .studio-cover') && $('.landing-main .project-links'), 'landing main missing')
  check(!$('.landing-auth') && !$('form') && !$('input[name=email]'), 'login form on landing')
  check(button('로그인') && button('회원가입'), 'header buttons')
  const header = $('.landing-header'), brand = $('.landing-header .landing-brand'), actions = $('.landing-header .landing-actions')
  const brandRect = brand.getBoundingClientRect(), actionsRect = actions.getBoundingClientRect(), headerRect = header.getBoundingClientRect()
  check(actionsRect.left > brandRect.right - 1, 'actions beside brand')
  check(actionsRect.right <= width + 1, 'actions inside viewport')
  const loginRect = button('로그인').getBoundingClientRect(), signupRect = button('회원가입').getBoundingClientRect()
  check(Math.abs(loginRect.top - signupRect.top) < 2 && loginRect.right <= signupRect.left + 1, 'header buttons one row')
  check(loginRect.height >= 44 && signupRect.height >= 44, 'header button target')
  check(headerRect.height <= 90, 'header height ' + headerRect.height)
  const introRect = $('#landing-title').getBoundingClientRect(), previewRect = $('.landing-workspace').getBoundingClientRect()
  const pitch = $('.landing-pitch').getBoundingClientRect()
  check(width > 900 ? pitch.left > introRect.right : pitch.top >= introRect.bottom, 'responsive hero hierarchy')
  check(Math.round(introRect.height / parseFloat(getComputedStyle($('#landing-title')).lineHeight)) === 2, 'two-line headline')
  const [start, jump] = all('.landing-hero-actions button').map(el => el.getBoundingClientRect())
  check(start.height >= 44 && jump.height >= 44 && start.top === jump.top && start.right <= jump.left, 'CTA row')
  check($('.st-list .st-row').getBoundingClientRect().bottom <= innerHeight, 'first task visible')
  check(previewRect.top >= introRect.bottom && previewRect.right <= width + 1 && previewRect.left >= 0, 'workspace placement')
  check(!$('.landing-main img, .landing-main svg') && $('.st-list .st-assignees .avatar'), 'workspace without illustrations')
  check(['할 일', '진행 중', '완료'].every(label => all('.st-list .preview-state').some(el => el.textContent === label)), 'real task states')
  check(!$('.landing-main').textContent.includes('검토 요청'), 'invalid state')
  check($('.st-list .st-review-next')?.textContent === '검토 대기', 'compact review label')
  for (const el of all('.project-links button, .st-list .st-row, .st-tools button, .preview-state')) {
    const rect = el.getBoundingClientRect()
    check(rect.left >= 0 && rect.right <= width + 1 && el.scrollWidth <= el.clientWidth + 1, 'clipped ' + el.textContent)
  }
  settleFooter('landing')
  fits('landing')
  return { intro: Math.round(introRect.height), preview: Math.round(previewRect.height) }
}
function settleAuth(view, heading) {
  const panel = $('.landing-auth .form-panel')
  check(panel && !$('#landing-title') && !$('.landing-main'), view + ' auth view missing')
  check(panel.querySelector('h2').textContent === heading, view + ' title ' + panel.querySelector('h2')?.textContent)
  const back = $('.landing-header .landing-back')
  check(back && back.textContent.includes('메인으로'), view + ' back link')
  check($('.landing-header .landing-brand'), view + ' brand link')
  const rect = panel.getBoundingClientRect()
  check(rect.left >= 0 && rect.right <= width + 1, view + ' panel inside viewport')
  settleFooter(view)
  fits(view)
  return { panel: Math.round(rect.height) }
}

async function verify() {
  root.render(<AuthProvider><Shell /></AuthProvider>)
  const capture = new URL(location.href).searchParams.has('capture')
  await until(() => $('#landing-title') && $('.studio-brand img')?.naturalWidth, 'landing')
  const layout = settleLanding()
  if (capture) { parent.report('PASS', JSON.stringify({ width, capture: true, ...layout })); return }

  // A browser with no refresh cookie lands on the introduction without an expiry message.
  check(reissues === 1, 'initial reissue ' + reissues)
  check(requests[0].url === '/api/members/reissue' && requests[0].credentials === 'include' && requests[0].auth === null, 'initial request')
  check(!all('[role=alert]').length, 'initial errors shown')
  check(!document.body.textContent.includes('만료'), 'expired message on first visit')
  check(!storageWrites.length, 'web storage writes ' + storageWrites)

  const initialRequests = requests.length
  for (const selector of ['.landing-hero-actions .is-primary', '.landing-closing .is-primary']) {
    $(selector).focus()
    $(selector).click()
    await until(() => $('input[name=email]') && document.activeElement === $('input[name=email]'), 'CTA email focus')
    check($('.auth-step').textContent.includes('2단계 중 1단계'), 'CTA signup')
    $('.landing-back').click()
    await until(() => $(selector) && document.activeElement === $(selector), 'CTA return focus ' + selector)
  }
  $('.landing-hero-actions .is-secondary').click()
  await until(() => document.activeElement === $('.project-links [aria-pressed=true]'), 'preview keyboard destination')
  check(!location.hash && requests.length === initialRequests, 'CTA navigation must stay local')
  async function choose(label, ready) {
    const control = all('.landing-main button').find(el => el.textContent.trim() === label && el.getClientRects().length)
    check(control && control.getBoundingClientRect().height >= 44, 'control ' + label)
    control.focus()
    control.click()
    await until(ready, 'preview ' + label)
    fits(label)
  }
  await choose('필터', () => $('[aria-label="상태 필터"]'))
  const filter = $('[aria-label="상태 필터"]')
  filter.value = '완료'
  filter.dispatchEvent(new Event('change', { bubbles: true }))
  await until(() => all('.st-list .st-row').length === 1 && $('.st-list .preview-state').textContent === '완료', 'filter completed')
  await choose('필터 해제', () => all('.st-list .st-row').length > 1)
  await choose('보드', () => $('.st-card'))
  const lanes = all('.st-board > section')
  check(lanes.length === 4 && lanes.every(lane => {
    const heading = lane.querySelector('h2')
    return heading.getClientRects().length && heading.innerText.includes(lane.dataset.boardStatus) &&
      Number(heading.querySelector('small')?.textContent) === lane.querySelectorAll('.st-card').length
  }), 'visible board headings and counts')
  check(lanes[2].dataset.boardStatus === '검토 대기' && lanes[2].innerText.includes('전시 포스터 디자인') &&
    lanes[2].querySelector('.preview-state')?.innerText === '진행 중', 'review queue separate from progress')
  await choose('목록', () => $('.st-list'))
  const detail = () => all('.preview-detail').find(el => el.getClientRects().length)
  await choose('작품 설명문 교정', () => detail()?.querySelector('h3').textContent === '작품 설명문 교정')
  await choose('팀원 요청', () => detail()?.textContent.includes('담당 변경 요청'))
  check(detail().textContent.includes('도움 요청'), 'help request missing')
  const recipient = detail().querySelectorAll('.tp-coord-form select')[1]
  check(recipient, 'request preview fields')
  recipient.selectedIndex = 1
  recipient.dispatchEvent(new Event('change', { bubbles: true }))
  await until(() => detail().querySelector('textarea'), 'request description')
  type(detail().querySelector('textarea'), '설명문 한 번 읽어 주세요.')
  await pause()
  await choose('도움 요청 보내기', () => detail().querySelector('[role=status]')?.textContent.includes('전송되지'))
  if ($('dialog[open]')) await choose('닫기', () => !$('dialog[open]'))
  await choose('달력', () => $('.st-calendar'))
  await choose('자료', () => $('.project-space').textContent.includes('포스터_v2.pdf'))
  check($('.project-files .project-file-filters input'), 'file search missing')
  check($('.project-file-more')?.textContent.includes('포스터_v1.pdf') && $('.project-space').textContent.includes('2번째 업로드'), 'grouped uploads')
  type($('.project-file-filters input'), '포스터_v1')
  await until(() => !$('.project-space').textContent.includes('포스터_v2.pdf') && $('.project-space').textContent.includes('포스터_v1.pdf'), 'older upload by name')
  type($('.project-file-filters input'), '전시 사진')
  await until(() => !$('.project-space').textContent.includes('포스터_v2.pdf') && $('.project-space').textContent.includes('전시 사진.zip'), 'file search')
  await choose('완료 점검', () => $('.project-space').textContent.includes('인쇄용 PDF'))
  check($('.submission-summary')?.textContent.includes('1/3 확인 완료'), 'completion summary')
  check($('.project-space [role=progressbar]')?.ariaValueNow === '1' && $('.feature-checks [role=progressbar]')?.ariaValueNow === '1', 'consistent example progress')
  await choose('할 일', () => $('.st-list'))
  check(requests.length === initialRequests && !location.hash, 'preview leaked to live workspace')
  settleLanding()

  // The logged-out footer uses the same dialog modal as the signed-in footer.
  const privacy = $('.workspace-footer [data-open-privacy]')
  check(privacy && privacy.getBoundingClientRect().height >= 44, 'privacy trigger')
  privacy.focus()
  privacy.click()
  await until(() => $('.privacy-dialog[open]') && $('.privacy-dialog[open] a[href^="mailto:guide@example.test"]'), 'privacy dialog')
  check($('.privacy-dialog[open]').textContent.includes('문의 및 삭제 요청'), 'privacy body')
  check($('.privacy-dialog[open]').contains(document.activeElement), 'privacy focus')
  const dialogRect = $('.privacy-dialog[open]').getBoundingClientRect()
  check(dialogRect.width <= width + 1 && dialogRect.left >= 0, 'dialog inside viewport')
  const close = $('.privacy-dialog[open] button[aria-label="닫기"]')
  close.focus()
  close.click()
  await until(() => !$('.privacy-dialog[open]'), 'privacy close')
  check(document.activeElement === privacy, 'privacy focus return')
  // Once the contact address is known, 문의하기 is a mailto link just like the signed-in footer.
  const mailLink = $('.workspace-footer-links a[href^="mailto:guide@example.test"]')
  check(mailLink && mailLink.textContent.includes('문의하기'), 'footer contact link')

  // Sign-up opens as its own view and returns to the landing cleanly.
  $('.landing-header .landing-signup').click()
  await until(() => $('.landing-auth .form-panel'), 'signup view')
  const signup = settleAuth('signup', '회원가입')
  await until(() => document.activeElement === $('input[name=email]'), 'sign-up focus')
  check($('.auth-step').textContent.includes('2단계 중 1단계'), 'signup step')
  check($('input[name=email]') && !$('input[name=password]'), 'signup fields')
  $('.landing-header .landing-back').click()
  await until(() => $('#landing-title') && !$('.landing-auth'), 'back to landing')
  settleLanding()

  await until(() => document.activeElement === $('.landing-signup'), 'return focus')

  // The brand mark also returns from the sign-in view to the landing.
  $('.landing-header .landing-login').click()
  await until(() => $('.landing-auth .form-panel'), 'login view')
  const login = settleAuth('login', '로그인')
  await until(() => document.activeElement === $('input[name=email]'), 'login focus')
  check($('input[name=email]') && $('input[name=password]') && button('로그인') && button('회원가입') && button('비밀번호를 잊으셨나요?'), 'login form')
  $('.landing-header .landing-brand').click()
  await until(() => $('#landing-title') && !$('.landing-auth'), 'brand back to landing')
  settleLanding()

  // Login keeps tokens in memory only; the session survives until the cookie says otherwise.
  $('.landing-header .landing-login').click()
  await until(() => $('.landing-auth .form-panel'), 'login view again')
  type($('input[name=email]'), user.email)
  type($('input[name=password]'), 'secret-pass')
  await pause()
  button('로그인').click()
  await until(() => $('#signed-in'), 'signed in')
  const loginCall = requests.find(call => call.url === '/api/members/login')
  check(loginCall && loginCall.credentials === 'include', 'login call')
  check(requests.some(call => call.url === '/api/members/me' && call.auth === 'Bearer token-1'), 'me authorized')
  check(storageWrites.join() === 'teampling-login-change', 'only an opaque change signal after login')
  const firstLogin = localStorage.getItem('teampling-login-change')
  check(!errors.length, errors.join(';'))

  // Logout asks the server to clear the cookie, then returns to the landing without an error.
  button('로그아웃').click()
  await until(() => $('#landing-title') && !$('.landing-auth'), 'landing after logout')
  const logoutCall = requests.find(call => call.url === '/api/members/logout')
  check(logoutCall && logoutCall.credentials === 'include' && logoutCall.auth === 'Bearer token-1', 'logout call')
  check(logouts === 1 && !cookieValid, 'cookie cleared on server')
  check(!all('[role=alert]').length && !document.body.textContent.includes('만료'), 'logout error shown')
  settleLanding()

  // An expired access token is renewed from the cookie and the original call is retried.
  $('.landing-header .landing-login').click()
  await until(() => $('.landing-auth .form-panel'), 'login view after logout')
  type($('input[name=email]'), user.email)
  type($('input[name=password]'), 'secret-pass')
  await pause()
  failProfile = true
  button('로그인').click()
  await until(() => button('로그인 상태 다시 확인') && $('[role=alert]'), 'profile retry immediately visible')
  check(!$('#landing-title') && !$('#signed-in'), 'failed profile hidden by landing')
  failProfile = false
  button('로그인 상태 다시 확인').click()
  await until(() => $('#signed-in'), 'second login')
  check(requests.filter(call => call.url === '/api/members/login').length === 2, 'unexpected extra login')
  const before = reissues
  accessToken = 'token-2'
  cookieValid = true
  const me = await apiRequest('/members/me')
  check(me.username === user.username, 'renewed response')
  check(reissues === before + 1, 'reissue after 401')
  const retried = requests.slice(-3)
  check(retried.some(call => call.url === '/api/members/me' && call.auth === 'Bearer token-2'), 'retried with fresh token')
  check(storageWrites.join() === 'teampling-login-change,teampling-logout-pending,teampling-login-change' &&
    localStorage.getItem('teampling-login-change') !== firstLogin && !errors.length, errors.join(';') || 'only explicit login rotates the signal')

  // Losing connectivity may leave the server cookie valid. A fresh mount must not restore it.
  failLogout = true
  button('로그아웃').click()
  await until(() => button('로그아웃 다시 시도') && $('[role=alert]'), 'failed logout recovery')
  check(cookieValid && !$('#signed-in') && !$('#landing-title'), 'not a successful logout')
  const beforeReload = reissues
  const previousRetry = button('로그아웃 다시 시도')
  root.render(<AuthProvider key="reload"><Shell /></AuthProvider>)
  await until(() => !previousRetry.isConnected && button('로그아웃 다시 시도'), 'reload while logout unresolved')
  check(reissues === beforeReload && !$('#signed-in'), 'restored while logout pending')
  failLogout = false
  button('로그아웃 다시 시도').click()
  await until(() => $('#landing-title'), 'logout recovery success')
  check(!cookieValid && !localStorage.getItem('teampling-logout-pending'), 'logout confirmed')
  // A failed logout must also survive remount with both stores full. Another tab can still confirm it.
  cookieValid = true
  root.render(<AuthProvider key="new-session"><Shell /></AuthProvider>)
  await until(() => $('#signed-in'), 'session before quota failure')
  const beforeQuota = reissues
  const setItem = Storage.prototype.setItem
  Storage.prototype.setItem = () => { throw new DOMException('full', 'QuotaExceededError') }
  failLogout = true
  try {
    button('로그아웃').click()
    await until(() => button('로그아웃 다시 시도'), 'logout failed with both stores full')
    const retry = button('로그아웃 다시 시도')
    root.render(<AuthProvider key="quota"><Shell /></AuthProvider>)
    await until(() => !retry.isConnected && button('로그아웃 다시 시도'), 'quota remount recovery')
    check(reissues === beforeQuota && !$('#signed-in'), 'restored after quota failure')
  } finally {
    Storage.prototype.setItem = setItem
    failLogout = false
  }
  cookieValid = false
  window.dispatchEvent(new StorageEvent('storage', { key: 'teampling-logout-pending', oldValue: '1', newValue: null, storageArea: localStorage }))
  await until(() => $('#landing-title'), 'other tab confirmed logout')
  const oldLanding = $('#landing-title')
  root.render(<AuthProvider key="confirmed"><Shell /></AuthProvider>)
  await until(() => !oldLanding.isConnected && $('#landing-title'), 'remount after other tab confirmed logout')
  check(reissues === beforeQuota + 1 && !$('#signed-in'), 'stale logout latch after confirmation')

  // Delay the first /me until the loading screen has actually unmounted the sign-in form.
  $('.landing-header .landing-login').click()
  await until(() => $('input[name=email]'), 'login before profile 401')
  type($('input[name=email]'), user.email)
  type($('input[name=password]'), 'secret-pass')
  await pause()
  const beforeLogin = requests.length
  let releaseProfile
  holdProfile = new Promise(resolve => { releaseProfile = resolve })
  button('로그인').click()
  await until(() => requests.at(-1).url === '/api/members/me' && $('main [role=status]') && !$('form'), 'delayed profile after login')
  check(cookieValid && requests[beforeLogin].url === '/api/members/login', 'login before delayed profile')
  accessToken = 'other-account'
  holdProfile = undefined
  releaseProfile()
  await until(() => $('.landing-auth [role=alert]') && $('input[name=password]'), 'profile 401 must show sign-in and error')
  settleAuth('profile 401', '로그인')
  check(!sessionTokens() && !$('#signed-in') && !button('로그인 상태 다시 확인'), 'unverified session retained')
  check(requests.length === beforeLogin + 2, 'reissued or retried without a verified account')
  check($('.landing-auth [role=alert]').textContent.includes('다시 로그인'), 'missing sign-in guidance')
  accessToken = 'explicit-login'
  type($('input[name=email]'), user.email)
  type($('input[name=password]'), 'secret-pass')
  await pause()
  button('로그인').click()
  await until(() => $('#signed-in'), 'explicit sign-in after profile 401')
  check(requests[beforeLogin + 2].url === '/api/members/login' && !errors.length, errors.join(';') || 'missing explicit login')
  parent.report('PASS', JSON.stringify({ width, ...layout, ...signup, ...login, contact: true, reissues, logouts, auth: true }))
}

verify().catch(error => parent.report('FAIL', `${error.message} ${errors.join(';')}`))
