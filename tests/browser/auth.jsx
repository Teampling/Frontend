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
function settleLayout() {
  const intro = $('.landing-intro'), panel = $('.landing-auth'), form = $('.landing-auth .form-panel')
  check(intro && panel && form, 'landing sections missing')
  const heading = $('#landing-title')
  check(heading.textContent.includes('흩어진 팀 일정과 파일') && heading.textContent.includes('한곳에서 끝까지'), 'headline')
  check(all('.landing-steps li').length === 3, 'workflow items')
  check(all('.landing-step-text strong').map(el => el.textContent).join('|') === '할 일 · 담당자 정리|팀원 요청 · 파일 모으기|마감 전 완료 점검', 'workflow titles')
  check($('.landing-preview') && all('.landing-preview-tasks li').length === 3, 'preview')
  check(all('.landing-chip').length === 3, 'chips')
  const introRect = intro.getBoundingClientRect(), panelRect = panel.getBoundingClientRect()
  if (width > 960) {
    check(panelRect.left >= introRect.right - 1, 'desktop columns ' + JSON.stringify({ intro: introRect.right, panel: panelRect.left }))
    check(Math.abs(introRect.top + introRect.height / 2 - (panelRect.top + panelRect.height / 2)) < 140, 'desktop alignment')
  } else {
    check(panelRect.top >= introRect.bottom - 1, 'mobile stack')
  }
  check(panelRect.right <= width + 1 && panelRect.left >= 0, 'panel inside viewport')
  for (const el of all('.landing-step-text small, .landing-preview-task, .landing-chip, .landing-lead')) {
    check(el.getBoundingClientRect().right <= width + 1, 'clipped ' + el.className + ' ' + el.textContent.slice(0, 20))
  }
  check($('.landing-footer .public-guide'), 'footer guide')
  check($('.landing-footer .public-guide summary').getBoundingClientRect().height >= 44, 'footer summary target')
  fits('landing')
  return { intro: Math.round(introRect.height), panel: Math.round(panelRect.height) }
}

async function verify() {
  root.render(<AuthProvider><Shell /></AuthProvider>)
  const capture = new URL(location.href).searchParams.has('capture')
  await until(() => $('#landing-title') && $('.landing-auth .form-panel') && $('.studio-brand img')?.naturalWidth, 'landing')
  const layout = settleLayout()
  if (capture) { parent.report('PASS', JSON.stringify({ width, capture: true, ...layout })); return }

  // A browser with no refresh cookie lands on the sign-in form without an expiry message.
  check(reissues === 1, 'initial reissue ' + reissues)
  check(requests[0].url === '/api/members/reissue' && requests[0].credentials === 'include' && requests[0].auth === null, 'initial request')
  check(!all('[role=alert]').length, 'initial errors shown')
  check(!document.body.textContent.includes('만료'), 'expired message on first visit')
  check(!storageWrites.length, 'web storage writes ' + storageWrites)
  check($('input[name=email]') && $('input[name=password]') && button('로그인') && button('회원가입') && button('비밀번호를 잊으셨나요?'), 'login form')

  // Login keeps tokens in memory only; the session survives until the cookie says otherwise.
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
  await until(() => $('#landing-title'), 'landing after logout')
  const logoutCall = requests.find(call => call.url === '/api/members/logout')
  check(logoutCall && logoutCall.credentials === 'include' && logoutCall.auth === 'Bearer token-1', 'logout call')
  check(logouts === 1 && !cookieValid, 'cookie cleared on server')
  check(!all('[role=alert]').length && !document.body.textContent.includes('만료'), 'logout error shown')

  // An expired access token is renewed from the cookie and the original call is retried.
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
  parent.report('PASS', JSON.stringify({ width, ...layout, reissues, logouts, auth: true }))
}

verify().catch(error => parent.report('FAIL', `${error.message} ${errors.join(';')}`))
