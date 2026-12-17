import { createRoot } from 'react-dom/client'
import { replaceSession } from '../../src/api/client'
import { useHashRoute } from '../../src/app/useHashRoute'
import { ProfilePage } from '../../src/profile/ProfilePage'
import '../../src/styles.css'

const $ = (selector, scope = document) => scope.querySelector(selector)
const button = (text, scope = document) => [...scope.querySelectorAll('button')].find(b => b.textContent === text)
const check = (ok, why) => { if (!ok) throw Error(why) }
async function until(read, why) {
  for (let i = 0; i < 100; i++) {
    const result = read()
    if (result) return result
    await new Promise(resolve => setTimeout(resolve, 15))
  }
  throw Error(why)
}
const width = innerWidth
const errors = [], reads = [], writes = []
addEventListener('error', event => errors.push(event.message))
addEventListener('unhandledrejection', event => errors.push(String(event.reason)))
const projects = [{ id: 'p', name: '전시 https://internal.test/file' }, { id: 'q', name: '독서회' }]
const people = [{ id: 'me', name: '민지' }, { id: 'peer', name: '지우' }]
const offline = [{ id: 'review', owner_id: 'peer', reviewer_id: 'me', title: '면담 진행', summary: '인터뷰 기록',
  version: 1, status: 'pending', correction: '' }]
offline.push(
  { ...offline[0], id: 'check', title: '초안 조사' },
  { ...offline[0], id: 'hidden', reviewer_id: 'someone', title: '타인 전용' },
)
const evidence = [
  { id: 'work:x', title: '할 일 작성만', summary: '작업 작성' },
  { id: 'result:x', title: '표지 https://private.test/image', summary: '결과물 등록', note: '내부 메모' },
  { id: 'review:x', title: '목차', summary: '검토 승인' },
]
window.fixtureMember = { member: { id: 'me', username: '민지', email: 'me@example.test' } }
replaceSession({ access_token: 'fixture', refresh_token: 'fixture' })
const ok = data => Response.json({ data })
let failRead = true, denied = false, reloads = 0
const reload = async () => { reloads++ }
window.fetch = async (url, init) => {
  if (!new Headers(init.headers).has('Authorization')) errors.push('not authenticated')
  const match = url.match(/^\/api\/project\/([pq])\/coordination$/)
  if (match && init.method === 'GET') {
    reads.push(match[1])
    if (denied) return Response.json({}, { status: 403 })
    if (failRead) return Response.json({}, { status: 503 })
    return ok({ people, works: [], dependencies: [], requests: [], offline: match[1] === 'p' ? offline : [],
      evidence: match[1] === 'p' ? evidence : [{ ...evidence[1], title: '독서 기록' }] })
  }
  const path = url.replace(/^\/api\/project\/p\/coordination/, '')
  const input = init.body && JSON.parse(init.body)
  writes.push([init.method, path, input])
  const row = offline.find(item => path.split('/')[2] === item.id)
  switch (`${init.method} ${path}`) {
    case 'POST /offline':
      offline.push({ ...input, id: 'mine', owner_id: 'me', version: 1, status: 'pending', correction: '' })
      break
    case 'PUT /offline/mine':
      Object.assign(row, input, { version: row.version + 1, status: 'pending' })
      break
    case 'DELETE /offline/mine?version=2':
      offline.splice(offline.findIndex(item => item.id === 'mine'), 1)
      break
    case 'PATCH /offline/review/review':
    case 'PATCH /offline/check/review':
      row.status = input.action === 'confirm' ? 'confirmed' : 'correction'
      row.correction = input.correction || ''
      row.version++
      break
    default:
      errors.push(init.method + ' ' + url)
      return Response.json({}, { status: 404 })
  }
  return ok(null)
}
function Account() {
  const { id, tab, detail, heading } = useHashRoute()
  return <div className="studio"><main><h1 ref={heading} tabIndex={-1}>내 정보</h1>
    <ProfilePage projects={projects} portfolio={id === 'portfolio'} projectId={tab === 'overview' ? undefined : tab}
      focusId={detail} reload={reload} />
  </main></div>
}
function fill(name, value) {
  const field = $(`[name=${name}]`)
  Object.getOwnPropertyDescriptor(Object.getPrototypeOf(field), 'value').set.call(field, value)
  field.dispatchEvent(new Event(field.tagName === 'SELECT' ? 'change' : 'input', { bubbles: true }))
}
async function verifyRecords(preview, picks) {
  check(!$('#coordination-hidden') && !document.body.textContent.includes('타인 전용'), 'unrelated offline review visible')
  button('앱 밖에서 한 일 추가').click()
  await until(() => $('[name=title]'), 'new offline form')
  check(!$('[name=reviewer_id] [value=me]'), 'self-review possible')
  check(button('저장하고 팀원 확인 요청').disabled, 'incomplete record submit available')
  fill('title', '자료 조사')
  fill('summary', '현장 답사 me@example.test 010-1234-5678')
  fill('reviewer_id', 'peer')
  await until(() => !button('저장하고 팀원 확인 요청').disabled, 'complete form')
  button('저장하고 팀원 확인 요청').click()
  const mine = await until(() => $('#coordination-mine'), 'offline create')
  check(picks().length === 3 && mine.innerText.includes('팀원 확인 대기'), 'new evidence missing')
  picks()[2].click()
  await until(() => preview.innerText.includes('현장 답사'), 'own offline record')
  check(preview.innerText.includes('팀원 확인 대기') && !/지우|example|010/.test(preview.textContent), 'offline masking')
  button('편집', mine).click()
  await until(() => $('[name=title]', mine)?.value === '자료 조사', 'edit saved record')
  fill('title', '자료 분류')
  await until(() => !button('수정하고 다시 팀원 확인 요청').disabled, 'edit enabled')
  button('수정하고 다시 팀원 확인 요청').click()
  await until(() => mine.innerText.includes('자료 분류') && button('삭제', mine), 'offline edit')
  check(!picks()[2].checked && !preview.innerText.includes('현장 답사'), 'old selection reused after edit')
  picks()[2].click()
  await until(() => preview.innerText.includes('자료 분류'), 'updated evidence')
  window.confirm = () => true
  button('삭제', mine).click()
  await until(() => !$('#coordination-mine') && !preview.innerText.includes('자료 분류'), 'offline delete')
  const review = $('#coordination-review')
  button('수정 요청', review).click()
  await until(() => $('[name=correction]'), 'correction form')
  check(button('수정 요청 보내기').disabled, 'empty correction submit available')
  fill('correction', '참여 일자 확인')
  await until(() => !button('수정 요청 보내기').disabled, 'correction enabled')
  button('수정 요청 보내기').click()
  await until(() => review.innerText.includes('수정 요청 내용'), 'requested correction')
  const checkRow = $('#coordination-check')
  button('이 내용이 맞아요', checkRow).click()
  await until(() => checkRow.innerText.includes('팀원 확인 완료'), 'confirm peer')
  check(!preview.innerText.includes('참여 일자') && picks().length === 2, 'private review leaked')
  const summary = '현장 답사 me@example.test 010-1234-5678'
  check(JSON.stringify(writes) === JSON.stringify([
    ['POST', '/offline', { title: '자료 조사', summary, reviewer_id: 'peer' }],
    ['PUT', '/offline/mine', { title: '자료 분류', summary, reviewer_id: 'peer', version: 1 }],
    ['DELETE', '/offline/mine?version=2', undefined],
    ['PATCH', '/offline/review/review', { action: 'correct', version: 1, correction: '참여 일자 확인' }],
    ['PATCH', '/offline/check/review', { action: 'confirm', version: 1 }],
  ]), 'offline payloads')
}
async function verify() {
  history.replaceState(null, '', '#account')
  createRoot($('#root')).render(<Account />)
  await until(() => $('[name=username]') && button('로그아웃'), 'existing account settings')
  const entry = $('a[href="#account/portfolio"]')
  check(entry, 'profile portfolio entry')
  let prompts = 0
  window.confirm = () => { prompts++; return true }
  fill('username', '임시 이름')
  entry.click()
  await until(() => $('a[href="#account/portfolio/p"]'), 'project picker')
  check($('a[href="#account/portfolio/q"]') && !reads.length && !$('[name=username]'), 'project first')
  check(prompts === 1, 'profile changes discarded silently')
  $('a[href="#account"]').click()
  await until(() => $('[name=username]')?.value === '민지' && button('저장').disabled, 'discarded settings still dirty')
  location.hash = '#account/portfolio/missing'
  await until(() => $('[role=alert]'), 'missing project')
  check(!reads.length, 'unknown project requested')
  $('a[href="#account/portfolio/p"]').click()
  const retry = await until(() => button('다시 불러오기'), 'retry')
  failRead = false
  retry.click()
  await until(() => $('#coordination-review'), 'project records after retry')
  check(reads.join() === 'p,p', 'extra snapshot reads')
  location.hash = '#account/portfolio/p/review'
  await until(() => document.activeElement.id === 'coordination-review', 'focus contribution')
  check(reads.length === 2, 'focus reloaded project')
  const preview = $('[aria-label="포트폴리오 미리보기"]')
  const picks = () => [...document.querySelectorAll('.tp-coord-picks input')]
  check(preview && button('선택한 0개 인쇄 / PDF 저장')?.disabled, 'empty live preview')
  check(picks().length === 2 && !preview.querySelector('li'), 'no authorship or review requests in picks')
  picks()[0].click()
  await until(() => preview.innerText.includes('표지'), 'select result')
  check(!/https:|internal|private|지우|목차|내부 메모/.test(preview.textContent), 'masked live preview')
  picks()[1].click()
  await until(() => preview.innerText.includes('목차'), 'select approval')
  check(document.documentElement.scrollWidth <= document.documentElement.clientWidth, 'overflow in preview')
  const remove = [...preview.querySelectorAll('li')].find(row => row.innerText.includes('목차'))
  button('빼기', remove).click()
  await until(() => !preview.innerText.includes('목차') && !picks()[1].checked, 'reversible selection')
  let printed
  window.print = () => { printed = $('body > .tp-coord-print')?.cloneNode(true) }
  button('선택한 1개 인쇄 / PDF 저장').click()
  check(printed?.textContent.includes('전시') && printed.textContent.includes('표지') && printed.textContent.includes('결과물 등록'), 'PDF content')
  check(!/https:|internal|private|지우|목차|내부 메모|면담|할 일 작성만/.test(printed.textContent) && !printed.querySelector('button,a,input'), 'PDF isolation')
  const printCSS = [...document.styleSheets].flatMap(sheet => [...sheet.cssRules])
    .filter(rule => rule instanceof CSSMediaRule && rule.conditionText === 'print').map(rule => [...rule.cssRules].map(r => r.cssText).join('')).join('')
  const style = document.createElement('style')
  style.textContent = printCSS
  document.head.append(style)
  check(!$('#root').getClientRects().length && $('.tp-coord-print').getClientRects().length, 'browser print exposes account')
  style.remove()
  button('선택 해제').click()
  await until(() => !preview.querySelector('li') && !picks()[0].checked, 'clear selection')
  picks()[0].click()
  await until(() => preview.querySelector('li'), 'restore selection')
  if (location.search.includes('capture')) { window.scrollTo(0, 0); return }
  await verifyRecords(preview, picks)
  location.hash = '#account/portfolio/q'
  await until(() => $('.tp-coord-picks')?.innerText.includes('독서 기록'), 'project change')
  check(!picks()[0].checked && !document.body.textContent.includes('표지'), 'cross-project leak')
  picks()[0].click()
  await until(() => $('.tp-coord-print')?.textContent.includes('독서 기록'), 'second project print selection')
  const previous = $('.tp-coord-print')
  window.fixtureMember.member.id = 'peer'
  location.hash = '#account/portfolio/q/other'
  await until(() => $('.tp-coord-print') && !previous.isConnected, 'member switch retained old print document')
  check(!picks()[0].checked, 'member switch retained selection')
  picks()[0].click()
  await until(() => $('.tp-coord-print')?.textContent.includes('독서 기록'), 'new member selection')
  denied = true
  dispatchEvent(new Event('teampling:activity'))
  await until(() => reloads === 1 && $('[role=alert]'), 'denied snapshot must reconcile projects')
  check(!$('.tp-coord-print') && !document.body.innerText.includes('독서 기록'), 'denied snapshot retained')
  check(!errors.length, errors.join('; '))
  parent.report('PASS', JSON.stringify({ width, reads, reloads, writes: writes.length }))
}
verify().catch(error => parent.report('FAIL', `${error.message}; ${errors.join(', ')}`))
