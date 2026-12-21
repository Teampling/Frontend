// node tests/browser/workspace.mjs chat-view
import { createRoot } from 'react-dom/client'
import { replaceSession } from '../../src/api/client'
import { ChatView } from '../../src/chat/ChatView'
import '../../src/styles.css'

const $ = selector => document.querySelector(selector)
const check = (ok, message) => { if (!ok) throw Error(message) }
async function until(test, message) {
  for (let i = 0; i < 100; i++) {
    if (test()) return
    await new Promise(resolve => setTimeout(resolve, 20))
  }
  throw Error(message)
}
function fill(field, value) {
  Object.getOwnPropertyDescriptor(Object.getPrototypeOf(field), 'value').set.call(field, value)
  field.dispatchEvent(new Event('input', { bubbles: true }))
}
const errors = [], sent = []
addEventListener('error', event => errors.push(event.message))
addEventListener('unhandledrejection', event => errors.push(String(event.reason)))
const me = { id: 'me', username: '지우' }, peer = { id: 'peer', username: '민서' }
window.fixtureMember = { member: me, accessToken: 'fixture' }
replaceSession({ access_token: 'fixture' })
const project = { id: 'p', name: '발표', member_records: [me, peer], tasks: [{ id: 'work', source_message_id: 'linked' }] }
const room = { id: 'group', type: 'group', project_id: project.id, project_wide: true, members: [me, peer], unread_count: 0 }
const message = { id: 'linked', chat_room_id: room.id, sender_id: peer.id, sender: peer, content: '발표 자료', created_at: '2026-12-15T10:00:00Z' }
window.fetch = async (url, options) => {
  if (!options.method || options.method === 'GET') {
    if (url === '/api/chat/projects/p/rooms') return Response.json({ data: [room, { ...room, id: 'dm', type: 'direct' }] })
    if (url === '/api/chat/rooms/group/messages?limit=50&offset=0') return Response.json({ data: [message,
      { ...message, id: 'new', content: '새 자료' }, { ...message, id: 'other', chat_room_id: 'dm', content: '다른 방' }] })
  }
  errors.push(url)
  throw Error('Unexpected request ' + url)
}
let socket
window.WebSocket = class {
  static OPEN = 1
  constructor() { socket = this }
  send(data) { sent.push(JSON.parse(data)) }
  close() {}
}
const root = createRoot($('#root'))
const render = key => root.render(<ChatView key={key} project={project} roomId={room.id} photo="" onRoomLink={() => {}} />)
const draft = () => $('.composer textarea')
const sends = () => sent.filter(frame => frame.type === 'message')
async function run() {
  render('initial')
  await until(() => $('.message-task') && draft(), 'missing conversation')
  check(document.querySelectorAll('.message').length === 2 && !$('.messages').textContent.includes('다른 방'), 'room scope')
  check($('#linked-task-linked')?.hash === '#project/p/work/work' && $('button.message-task'), 'task actions')
  check($('.composer button').disabled && $('.chat-connection'), 'connecting state')
  socket.readyState = WebSocket.OPEN
  socket.onopen()
  await until(() => !$('.chat-connection'), 'not connected')
  fill($('.room-list input'), peer.username)
  await until(() => document.querySelectorAll('.room-row').length === 1 && $('.room-row').hash.endsWith('/dm'), 'room filtering')
  fill(draft(), '초안 유지')
  $('.message-search-toggle').click()
  await until(() => $('.history-search') && !draft(), 'history search')
  $('.history-tools button').click()
  await until(() => draft()?.value === '초안 유지', 'draft lost on search')
  check(document.activeElement === $('.message-search-toggle'), 'search focus')
  draft().dispatchEvent(new CompositionEvent('compositionstart', { bubbles: true }))
  const enter = () => draft().dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true, cancelable: true }))
  enter()
  check(!sends().length, 'IME submitted')
  draft().dispatchEvent(new CompositionEvent('compositionend', { bubbles: true }))
  enter()
  await until(() => $('.outgoing.is-sending') && !draft().value, 'outgoing message')
  check(sends().length === 1 && sends()[0].content === '초안 유지' && sends()[0].room_id === room.id, 'wrong send')
  fill(draft(), '다음 초안')
  const previous = draft()
  render('return')
  await until(() => draft() && draft() !== previous && $('.outgoing.is-unknown'), 'pending bubble did not survive remount')
  check(draft().value === '다음 초안' && $('.room-list input').value === peer.username, 'stored drafts')
  check($('.outgoing button').disabled, 'retry enabled while connecting')
  $('.outgoing button:last-child').click()
  await until(() => !$('.outgoing'), 'discard failed')
  check(!errors.length && sends().length === 1, errors.join(', ') || 'duplicate send')
  parent.report('PASS', JSON.stringify({ width: innerWidth, messagesSent: sends().length }))
}
run().catch(error => parent.report('FAIL', String(error) + ' ' + errors.join(', ')))
