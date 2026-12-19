import { createRoot } from 'react-dom/client'
import { AuthProvider, useAuth } from '../../src/app/AuthProvider'
import { AuthPage } from '../../src/app/AuthPage'
import { apiRequest } from '../../src/api/client'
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
Storage.prototype.setItem = function (key, value) { storageWrites.push(key); return nativeSetItem.call(this, key, value) }

let accessToken = 'token-1'
let cookieValid = false
let reissues = 0
let logouts = 0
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
    cookieValid = false
    return new Response(null, { status: 204 })
  }
  if (url === '/api/members/me') {
    if (request.credentials !== 'include') errors.push('me credentials')
    if (request.auth !== 'Bearer ' + accessToken) return Response.json({ code: 'AUTH_401' }, { status: 401 })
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
  Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set.call(input, value)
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
  check($('.landing-main .landing-intro') && $('.landing-main .landing-sample'), 'landing main missing')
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
  const heading = $('#landing-title')
  check(heading.textContent.includes('팀 프로젝트 공간'), 'headline')
  const introRect = $('.landing-intro').getBoundingClientRect(), previewRect = $('.landing-sample').getBoundingClientRect()
  check(previewRect.top >= introRect.bottom - 1 && previewRect.right <= width + 1 && previewRect.left >= 0, 'preview placement')
  check(all('.sample-state').map(el => el.textContent).join('|') === '완료|진행 중|할 일', 'task states')
  check(!$('.landing-main').textContent.includes('검토 요청'), 'invalid task state')
  for (const el of all('.sample-switch button, .sample-tasks td, .sample-tasks th, .landing-intro h1')) {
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
  await until(() => $('#landing-title') && $('.studio-brand img')?.naturalWidth && $('.landing-intro img')?.naturalWidth, 'landing')
  const layout = settleLanding()
  if (capture) { parent.report('PASS', JSON.stringify({ width, capture: true, ...layout })); return }

  // A browser with no refresh cookie lands on the introduction without an expiry message.
  check(reissues === 1, 'initial reissue ' + reissues)
  check(requests[0].url === '/api/members/reissue' && requests[0].credentials === 'include' && requests[0].auth === null, 'initial request')
  check(!all('[role=alert]').length, 'initial errors shown')
  check(!document.body.textContent.includes('만료'), 'expired message on first visit')
  check(!storageWrites.length, 'web storage writes ' + storageWrites)

  const tabs = all('.sample-switch button')
  check(tabs.length === 3 && tabs.every(el => el.getBoundingClientRect().height >= 44), 'preview buttons')
  check(tabs[0].getAttribute('aria-pressed') === 'true', 'initial task preview')
  for (const [index, expected] of [
    [1, ['도움 요청', '담당 변경 요청', '산책지도_v1.pdf', '산책지도_v2.pdf']],
    [2, ['달력', '완료 점검', '5월 16일', '인쇄용 파일이 빠졌어요']],
    [0, ['담당자', '마감일', '골목길 지도 그리기']],
  ]) {
    const tab = tabs[index]
    tab.focus()
    tab.click()
    await until(() => tab.getAttribute('aria-pressed') === 'true', 'preview switch ' + index)
    check(all('.sample-switch [aria-pressed=true]').length === 1 && document.activeElement === tab, 'preview selection')
    check(expected.every(text => $('.sample-content').textContent.includes(text)), 'preview content ' + index)
    fits('preview ' + index)
  }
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
  check($('.auth-step').textContent.includes('2단계 중 1단계'), 'signup step')
  check($('input[name=email]') && !$('input[name=password]'), 'signup fields')
  $('.landing-header .landing-back').click()
  await until(() => $('#landing-title') && !$('.landing-auth'), 'back to landing')
  settleLanding()

  // The brand mark also returns from the sign-in view to the landing.
  $('.landing-header .landing-login').click()
  await until(() => $('.landing-auth .form-panel'), 'login view')
  const login = settleAuth('login', '로그인')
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
  check(!storageWrites.length, 'storage after login')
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
  button('로그인').click()
  await until(() => $('#signed-in'), 'second login')
  const before = reissues
  accessToken = 'token-2'
  cookieValid = true
  const me = await apiRequest('/members/me')
  check(me.username === user.username, 'renewed response')
  check(reissues === before + 1, 'reissue after 401')
  const retried = requests.slice(-3)
  check(retried.some(call => call.url === '/api/members/me' && call.auth === 'Bearer token-2'), 'retried with fresh token')
  check(!storageWrites.length && !errors.length, errors.join(';') || 'storage writes')
  parent.report('PASS', JSON.stringify({ width, ...layout, ...signup, ...login, contact: true, reissues, logouts, auth: true }))
}

verify().catch(error => parent.report('FAIL', `${error.message} ${errors.join(';')}`))
