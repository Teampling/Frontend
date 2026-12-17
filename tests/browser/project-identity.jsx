import { createRoot } from 'react-dom/client'
import { replaceSession } from '../../src/api/client'
import { ProjectList } from '../../src/projects/ProjectList'
import { ProjectSettings } from '../../src/projects/ProjectSettings'
import { ProjectPage } from '../../src/projects/ProjectPage'
import { ChatDirectory } from '../../src/chat/RoomLists'
import '../../src/styles.css'

const $ = selector => document.querySelector(selector)
const check = (ok, why) => { if (!ok) throw Error(why) }
const until = async (read, why) => {
  for (let i = 0; i < 100; i++) {
    const value = read()
    if (value) return value
    await new Promise(resolve => setTimeout(resolve, 20))
  }
  throw Error(why)
}
const width = innerWidth
const noOverflow = scope => check(document.documentElement.scrollWidth <= document.documentElement.clientWidth, scope + ' overflow ' + width)
const root = createRoot($('#root'))
const render = component => root.render(<div className="studio"><main>{component}</main></div>)
const owner = { id: 'me', username: '지우' }
window.fixtureMember = { member: owner, accessToken: 'fixture' }
replaceSession({ access_token: 'fixture', refresh_token: 'fixture' })
const project = { id: 'p', leader_id: 'me', name: '독서회', description: '한 학기', banner: 'fold', cover_id: 'version-a',
  start_date: '2026-10-01', due: '2026-12-30', member_records: [owner, { id: 'other', username: '현우' }], notices: [],
  tasks: ['진행 중', '완료'].map((status, i) => ({ status, title: '작품 비교 ' + i, id: String(i), due: '2026-12-28', assignee_ids: ['other'] })) }
let creates = 0, puts = 0, removes = 0
const projects = [project, ...Array.from({ length: 6 }, (_, i) => ({ id: 'p' + (i + 2), name: `독서회 ${i + 2}`, banner: 'loop' }))]
const sockets = new Map()
const messages = new Map(projects.map(({ id }) => [id, { content: '이전 대화' }]))
const roomReads = []
const unavailable = new Set()
const errors = []
const noop = async () => {}
const common = { projects: [project], reload: noop, onOpen: noop, headingRef: { current: null } }
const source = { data: [], refresh: noop }
window.WebSocket = class {
  constructor(url) {
    this.id = url.pathname.match(/^\/api\/chat\/ws\/projects\/(p[2-6]?)$/)?.[1]
    if (!this.id || sockets.has(this.id)) errors.push(url.pathname)
    sockets.set(this.id, this)
  }
  close() { sockets.delete(this.id) }
}
addEventListener('error', e => errors.push(e.message))
addEventListener('unhandledrejection', e => errors.push(String(e.reason)))
const png = Uint8Array.from(atob('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+X6ioAAAAASUVORK5CYII='), c => c.charCodeAt(0))
const ok = data => Response.json({ data })
window.fetch = async (url, init) => {
  const request = `${init?.method || 'GET'} ${url}`
  if (!new Headers(init.headers).has('Authorization')) errors.push('not authenticated')
  const id = request.match(/^GET \/api\/chat\/projects\/(p[2-7]?)\/rooms$/)?.[1]
  if (id) {
    roomReads.push(id)
    if (unavailable.has(id)) return Response.json({}, { status: 503 })
    const last_message = messages.get(id)
    return ok([{ id: 'g', type: 'group', members: [], last_message, unread_count: last_message.unread ?? 0 }])
  }
  switch (request) {
    case 'GET /api/project/p/cover': return new Response(png, { headers: { 'Content-Type': 'image/png' } })
    case 'POST /api/project': creates++; return ok({ id: 'new' })
    case 'PUT /api/project/new/cover':
      if (init.body.get('file')?.name !== '여행.png') errors.push('multipart name')
      return ++puts === 1 ? Response.json({}, { status: 500 }) : ok({ cover_id: 'new' })
    case 'PATCH /api/project/p': return ok(project)
    case 'DELETE /api/project/p/cover': removes++; return ok(null)
    default: errors.push(request); return Response.json({}, { status: 404 })
  }
}
function input(name, value) {
  const el = $(`[name="${name}"]`)
  Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set.call(el, value)
  el.dispatchEvent(new Event('input', { bubbles: true }))
}
async function verifyChat() {
  // Drive only the directory interval; real debounce timers and React effects still run.
  const { setInterval, clearInterval } = window
  const polls = new Map()
  window.setInterval = (fn, delay) => {
    const timer = setInterval(fn, delay)
    polls.set(timer, fn)
    return timer
  }
  window.clearInterval = timer => { polls.delete(timer); clearInterval(timer) }
  const row = id => document.getElementById(`directory-room-${id}/g`)
  const notify = id => sockets.get(id).onmessage({ data: JSON.stringify({ type: 'message' }) })
  render(<ChatDirectory projects={projects} onOpen={noop} />)
  await until(() => row('p')?.querySelector('img')?.naturalWidth && row('p7'), 'chat artwork and seventh room')
  check(row('p').querySelector('strong').innerText === '독서회 단체 채팅' && !document.body.innerText.includes('채팅방 새로고침'), 'chat identity')
  check(sockets.size === 6 && !sockets.has('p7'), 'socket cap')
  const colors = projects.slice(1).map(({ id }) => {
    const avatar = row(id).querySelector('.room-project')
    const { color, backgroundColor } = getComputedStyle(avatar)
    check(avatar.innerText === '독' && color === 'rgb(255, 255, 255)', 'missing white initial')
    const [r, g, b] = backgroundColor.match(/\d+/g).map(n => {
      const c = Number(n) / 255
      return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4
    })
    check(1.05 / (0.2126 * r + 0.7152 * g + 0.0722 * b + 0.05) >= 4.5, 'low initial contrast')
    return backgroundColor
  })
  check(new Set(colors).size === colors.length, 'identical loop backgrounds')
  roomReads.length = 0
  messages.set('p6', { content: '연결 직후' })
  sockets.forEach(socket => socket.onopen())
  await until(() => row('p6').innerText.includes('연결 직후') && roomReads.length === 6, 'socket open refresh')

  // The server commits these after the open GET, without delivering any frame.
  roomReads.length = 0
  messages.set('p', { content: '구독 전 대화', created_at: '2026-12-16T01:00:00Z', unread: 2 })
  messages.set('p7', { content: '일곱 번째 대화', created_at: '2026-12-16T02:00:00Z', unread: 3 })
  check(polls.size === 1, 'expected one directory timer')
  polls.forEach(tick => tick())
  await until(() => row('p7').innerText.includes('일곱 번째 대화'), 'unsubscribed project fallback')
  await until(() => row('p').innerText.includes('구독 전 대화'), 'ready socket missed subscription gap')
  check(new Set(roomReads).size === 7 && roomReads.length === 7, 'poll must read each project once')
  check($('.room-row') === row('p7') && row('p7').querySelector('.room-unread')?.innerText === '3' && row('p').querySelector('.room-unread')?.innerText === '2', 'order and unread')
  messages.set('p', { content: '실시간 대화' })
  notify('p')
  await until(() => row('p').innerText.includes('실시간 대화'), 'live directory refresh')
  const alert = () => $('.chat-directory [role=alert]')
  const retry = () => $('.chat-directory').innerText.includes('채팅방 다시 불러오기')
  unavailable.add('p2')
  unavailable.add('p3')
  polls.forEach(tick => tick())
  await until(() => alert() && retry() && !row('p2') && !row('p3'), 'failed reads must hide stale rooms')
  check(row('p') && row('p7'), 'successful projects must stay visible')
  unavailable.delete('p2')
  notify('p2')
  await until(() => row('p2'), 'first project did not recover')
  check(alert() && retry() && !row('p3'), 'other project failure cleared too soon')
  unavailable.delete('p3')
  notify('p3')
  await until(() => row('p3'), 'second project did not recover')
  check(!alert() && !retry(), 'stale failure after automatic recovery')
  noOverflow('rooms')
  render(<ProjectSettings project={project} reload={noop} />)
  await until(() => $('.studio-settings .cover-upload button') && !polls.size && !sockets.size, 'directory cleanup')
  Object.assign(window, { setInterval, clearInterval })
}
async function verify() {
  render(<ProjectList {...common} />)
  const search = await until(() => $('.team-directory-tools .list-search'), 'search')
  await until(() => getComputedStyle(search.parentElement).display === 'flex', 'directory CSS not ready')
  const right = $('.team-sort').getBoundingClientRect()
  const rect = search.getBoundingClientRect()
  const full = search.parentElement.getBoundingClientRect()
  check(width < 1100 || rect.width > 540, `search capped at ${rect.width}/${full.width}`)
  check(rect.width >= (right.y >= rect.bottom ? full.width : full.width - right.width - 22) - 1, 'project search does not fill the row')
  await until(() => $('.team-art img')?.naturalWidth, 'project artwork')
  noOverflow('projects')
  render(<ProjectPage {...common} project={project} tab="overview" tasks={source} members={source} notices={source} />)
  await until(() => $('.project-overview'), 'overview')
  const worker = $('.member-workload a[href="#project/p/work/member-other"]')
  check(worker && /진행 중 1/.test(worker.textContent) && /완료 1/.test(worker.textContent) && worker.textContent.includes('작품 비교 0'), 'missing member tasks')
  check($('.member-workload').textContent.includes('팀장'), 'missing leadership')
  await until(() => $('.studio-cover img.project-cover-photo')?.naturalWidth, 'overview cover')
  check(getComputedStyle($('.studio-cover .studio-banner svg')).display === 'none', 'theme bleeds through the image')
  noOverflow('overview')
  if (location.search.includes('capture=1')) return
  await verifyChat()
  $('.cover-upload button').click()
  await until(() => $('.cover-upload [role=status]'), 'reset preview')
  $('.studio-settings .primary').click()
  await until(() => removes, 'delete cover: ' + errors.join(','))
  location.hash = '#projects/new'
  render(<ProjectList {...common} />)
  const file = await until(() => $('.team-directory [type=file]'), 'create image input')
  input('name', '과제'); input('start', '2026-12-01'); input('due', '2026-12-30')
  const transfer = new DataTransfer()
  transfer.items.add(new File([png], '여행.png', { type: 'image/png' }))
  file.files = transfer.files; file.dispatchEvent(new Event('change', { bubbles: true }))
  await until(() => $('.cover-preview')?.naturalWidth, 'preview')
  noOverflow('create')
  check(puts === 0, 'uploaded before save')
  $('.team-directory .primary').click()
  const retry = await until(() => $('.cover-retry button:not(:disabled)'), 'partial error with retry')
  retry.click()
  await until(() => location.hash === '#project/new/overview', 'project open')
  check(creates === 1 && puts === 2 && removes === 1, 'retry duplicated project')
  check(!errors.length, errors.join('; '))
  parent.report('PASS', JSON.stringify({ width, search: Math.round(rect.width), member: true, live: messages.get('p').content, gap: true, seventh: true, recovered: true, creates, puts, removes }))
}
verify().catch(error => parent.report('FAIL', `${error.message}; ${errors.join(', ')}`))
