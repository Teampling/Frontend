import { createRoot } from 'react-dom/client'
import { NoticeView } from '../../src/notices/NoticeView'
import { useHashRoute } from '../../src/app/useHashRoute'
import { replaceSession } from '../../src/api/client'
import '../../src/styles.css'

const root = createRoot(document.querySelector('#root'))
const $ = selector => document.querySelector(selector)
const pause = () => new Promise(resolve => setTimeout(resolve, 25))
const check = (value, message) => { if (!value) throw Error(message) }
async function until(test, message) {
  for (let i = 0; i < 80; i++) { if (test()) return; await pause() }
  throw Error(message)
}
window.fixtureMember = { member: { id: 'reader' } }
replaceSession({ access_token: 'fixture' })
const original = { id: 'action', title: '최종 일정이 바뀌었어요', detail: '금요일 오후 2시까지 모여 주세요.',
  requires_ack: true, content_revision: 7, acknowledged: false, created_at: '2026-09-01T08:00:00Z' }
let required = original
const writes = []
window.fetch = async (url, options) => {
  writes.push(`${options.method} ${url}`)
  if (writes.length === 1) {
    required = { ...required, content_revision: 8, detail: '토요일 오전 10시로 변경됐어요.' }
    return Response.json({ code: 'NOTICE_CHANGED' }, { status: 409 })
  }
  required = { ...required, acknowledged: true }
  return Response.json({ data: required })
}
function show(selected) {
  const project = { id: 'p', leader_id: 'leader', notices: [
    { id: 'general', title: '일반 공지', pinned: true },
    { ...required, id: 'done', title: '지난 일정', acknowledged: true }, required,
  ] }
  root.render(<main className="studio"><NoticeView project={project} selected={selected} key={selected ?? 'list'}
    onOpen={e => { e.preventDefault(); show('action') }} reload={async () => show(selected)} /></main>)
}
function RoutedNotices() {
  const { id, detail, heading, rememberLink, returnTo } = useHashRoute()
  const project = { id, leader_id: 'leader', notices: [
    ...Array.from({ length: 10 }, (_, i) => ({ id: `normal-${i}`, title: `일정 안내 ${i}`, pinned: true })),
    ...Array.from({ length: 11 }, (_, i) => ({ ...original, id: `pending-${i}`, title: `필수 일정 ${i}` })),
  ] }
  return <main className="studio">
    <h1 ref={heading} tabIndex={-1}>공지 테스트</h1>
    <NoticeView key={detail ?? 'list'} project={project} selected={detail} returnTo={returnTo}
      onOpen={rememberLink} reload={async () => {}} />
  </main>
}
async function verifyListReturn() {
  history.replaceState(null, '', '#project/archive/notices')
  root.render(<RoutedNotices />)
  await until(() => $('#notice-row-normal-0'), 'archive list')
  const search = $('input[type=search]')
  Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set.call(search, '일정')
  search.dispatchEvent(new Event('input', { bubbles: true }))
  await until(() => $('[role=status]')?.textContent.includes('21개'), 'archive search')
  $('.notice-ack-filter').click()
  await until(() => $('#notice-row-pending-0') && !$('#notice-row-normal-0'), 'archive filter')
  const older = () => $('#notice-row-pending-10')
  check(!older(), 'older notice already visible')
  $('.list-more button').click()
  await until(() => older() && document.activeElement === older(), 'older notice focus')
  older().click()
  await until(() => $('.notice-detail h2')?.textContent === '필수 일정 10', 'older notice detail')
  $('.task-back').click()
  await until(() => $('.notice-ack-filter'), 'remounted archive list')
  check($('input[type=search]').value === '일정' && $('.notice-ack-filter').getAttribute('aria-pressed') === 'true'
    && !$('#notice-row-normal-0'), 'lost required-only search on return')
  check(older() && document.activeElement === older(), 'lost older notice focus on return')
  for (const [member, project] of [['other', 'archive'], ['reader', 'other']]) {
    const previous = $('.notice-ack-filter')
    window.fixtureMember.member.id = member
    history.replaceState(null, '', `#project/${project}/notices`)
    root.render(<RoutedNotices key={member + '/' + project} />)
    await until(() => !previous.isConnected && $('.notice-ack-filter'), 'new archive scope')
    check(!$('input[type=search]').value && $('.notice-ack-filter').getAttribute('aria-pressed') === 'false'
      && $('#notice-row-normal-0') && !$('#notice-row-pending-0'), 'list state leaked across members or projects')
  }
}
async function verifyChangedAfterSuccess() {
  const before = writes.length
  required = original
  window.fetch = async (url, options) => {
    writes.push(`${options.method} ${url}`)
    const saved = { ...required, acknowledged: true }
    required = { ...required, content_revision: 8, detail: '일요일로 변경됐어요.' }
    return Response.json({ data: saved })
  }
  show('action')
  await until(() => $('.notice-confirm') && $('.notice-detail').textContent.includes('금요일'), 'revision 7 detail')
  $('.notice-confirm').click()
  await until(() => $('.notice-detail')?.textContent.includes('일요일') && $('.notice-confirm:enabled')
    && $('[role=status]'), 'revision 8 after successful receipt')
  check(writes.slice(before).join() === 'POST /api/project/p/notice/action/ack?content_revision=7', 'unexpected receipt after edit')
  const message = $('[role=status]').textContent
  check(!message.includes('읽음 확인을 보냈어요.') && message.includes('공지 내용이 바뀌었어요.') && message.includes('다시 확인'),
    'revision 7 success misreported for revision 8')
}
async function verify() {
  show()
  await until(() => $('#notice-row-action'), 'notice list')
  check($('#notice-row-action').textContent.includes('읽음 확인 필요'), 'missing required read receipt')
  check($('#notice-row-done').textContent.includes('읽음 확인 완료'), 'missing confirmed receipt')
  check(!$('#notice-row-general').textContent.includes('읽음 확인'), 'ordinary notice marked')
  check($('.notice-ack-filter')?.textContent.includes('1건'), 'unconfirmed count')
  $('.notice-ack-filter').click()
  await until(() => !$('#notice-row-general') && !$('#notice-row-done'), 'unconfirmed filter')
  $('#notice-row-action').click()
  await until(() => $('.notice-detail .notice-confirm'), 'confirmation action')
  check(!writes.length && !$('.notice-detail').textContent.includes('다시 알리기'), 'unauthorized or implicit confirmation')
  check(document.documentElement.scrollWidth <= document.documentElement.clientWidth, 'detail overflow')
  if (new URLSearchParams(location.search).has('capture')) return
  $('.notice-confirm').click()
  await until(() => $('[role=status]')?.textContent.includes('다시 확인') && $('.notice-detail').textContent.includes('토요일'), 'changed notice')
  check(writes.length === 1 && $('.notice-confirm'), 'revision change must not auto-confirm')
  $('.notice-confirm').click()
  await until(() => $('.notice-detail')?.textContent.includes('읽음 확인 완료') && !$('.notice-confirm'), 'receipt updated')
  check($('[role=status]')?.textContent.includes('읽음 확인을 보냈어요.'), 'missing matching revision success')
  check(writes.join() === [7, 8].map(v => `POST /api/project/p/notice/action/ack?content_revision=${v}`).join(), 'wrong receipt revision')
  show()
  await until(() => $('#notice-row-general'), 'return to list')
  check(!$('.notice-ack-filter'), 'stale count')
  await verifyListReturn()
  check(writes.length === 2, 'navigation must not confirm notices')
  await verifyChangedAfterSuccess()
  parent.report('PASS', JSON.stringify({ width: innerWidth, receipts: writes.length }))
}
verify().catch(e => parent.report('FAIL', e.message))
