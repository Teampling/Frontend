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
const projects = [{ id: 'p', name: '동네 기록 전시 https://internal.test/file', leader_id: 'peer',
  start_date: '2026-03-02', end_date: '2026-05-31', description: '골목의 변화를 사진과 글로 소개하는 전시입니다. https://internal.test/brief' },
  { id: 'q', name: '독서회' }]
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
const works = [
  { id: 'w1', title: '표지 디자인', end_date: '2026-04-01', state: 'done', assignee_ids: ['me'], can_edit_dependencies: true, blocked: false, overdue: false },
  { id: 'w2', title: '도록 편집', end_date: '2026-05-01', state: 'doing', assignee_ids: ['me', 'peer'], can_edit_dependencies: true, blocked: false, overdue: false },
  { id: 'w3', title: '전시장 안내', end_date: '2026-05-10', state: 'planned', assignee_ids: ['peer'], can_edit_dependencies: true, blocked: false, overdue: false },
]
const requests = [{ id: 'req1', work_id: 'w2', sender_id: 'peer', recipient_id: 'me', kind: 'help', status: 'pending',
  progress: '', working_material: '', remaining: '', next_availability: '' }]
window.fixtureMember = { member: { id: 'me', username: '민지', email: 'me@example.test' } }
replaceSession({ access_token: 'fixture' })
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
    return ok({ people, works: match[1] === 'p' ? works : [], dependencies: [], requests: match[1] === 'p' ? requests : [], offline: match[1] === 'p' ? offline : [],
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
function setFieldValue(field, value) {
  Object.getOwnPropertyDescriptor(Object.getPrototypeOf(field), 'value').set.call(field, value)
  field.dispatchEvent(new Event('input', { bubbles: true }))
}
async function inlineEdit(preview, name, value) {
  const target = $(`[data-pf-edit="${name}"]`, preview)
  check(target && !target.querySelector('[data-pf-edit-input]'), `inline edit target ${name}`)
  target.click()
  const field = await until(() => $(`[data-pf-edit-input="${name}"]`, preview), `inline editor ${name}`)
  check(field.matches('input,textarea'), `inline editor field ${name}`)
  setFieldValue(field, value)
  await until(() => $(`[data-pf-edit-input="${name}"]`, preview)?.value === value, `inline value ${name}`)
  field.blur()
  if ($(`[data-pf-edit-input="${name}"]`, preview)) field.dispatchEvent(new FocusEvent('focusout', { bubbles: true }))
  await until(() => !$(`[data-pf-edit-input="${name}"]`, preview), `inline edit closed ${name}`)
}
function bytesInclude(buffer, text) {
  const needle = new TextEncoder().encode(text)
  const hay = new Uint8Array(buffer)
  outer: for (let i = 0; i <= hay.length - needle.length; i++) {
    for (let j = 0; j < needle.length; j++) if (hay[i + j] !== needle[j]) continue outer
    return true
  }
  return false
}
async function verifyRecords(preview, picks) {
  check(!$('#coordination-hidden') && !document.body.textContent.includes('타인 전용'), 'unrelated offline review visible')
  button('앱 밖에서 한 일 추가').click()
  await until(() => $('[name=title]'), 'new offline form')
  check(!$('[name=reviewer_id] [value=me]'), 'self-review possible')
  check(button('저장하고 팀원 확인 요청').disabled, 'incomplete record submit available')
  fill('title', '자료 조사')
  window.confirm = () => false
  button('기록 추가 닫기').click()
  await new Promise(resolve => setTimeout(resolve, 15))
  check($('[name=title]')?.value === '자료 조사', 'offline draft discarded without confirmation')
  fill('summary', '현장 답사 me@example.test 010-1234-5678')
  fill('reviewer_id', 'peer')
  await until(() => !button('저장하고 팀원 확인 요청').disabled, 'complete form')
  button('저장하고 팀원 확인 요청').click()
  const mine = await until(() => $('#coordination-mine'), 'offline create')
  check(picks().length === 3 && mine.innerText.includes('팀원 확인 대기'), 'new evidence missing')
  picks()[2].click()
  await until(() => preview.innerText.includes('현장 답사'), 'own offline record')
  check(preview.innerText.includes('팀원 확인 대기') && !/example|010/.test(preview.textContent), 'offline masking')
  check(preview.innerText.includes('민지 → 지우'), 'offline confirmation relation')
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
async function verifyDraftGuard() {
  const project = '#account/portfolio/p'
  const field = $('[name=portfolioAction]')
  const draft = field.value
  const before = reads.length
  let prompts = 0
  window.confirm = () => { prompts++; return false }
  history.back()
  await until(() => history.state?.teamplingRoute?.hash === project, 'Back to same project')
  check(!prompts && field.isConnected, 'same-project Back prompted or reset draft')
  history.back()
  await until(() => prompts === 1 && location.hash === project, 'dirty Back to picker was not blocked once')
  location.hash = '#account/portfolio/q'
  await until(() => prompts === 2 && location.hash === project, 'dirty project hash was not blocked once')
  history.forward()
  await until(() => prompts === 3 && location.hash === project, 'dirty Forward was not blocked once')
  location.hash = project + '/check'
  await until(() => document.activeElement.id === 'coordination-check', 'dirty same-project focus')
  check(prompts === 3 && reads.length === before && field.isConnected && field.value === draft, 'dirty guard lost draft or reloaded project')
}
async function verify() {
  if (width < 500) Object.defineProperty(window, 'navigation', { value: undefined })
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
  check($('.profile-portfolio h2')?.textContent === '포트폴리오 만들기', 'portfolio builder title')
  check($('a[href="#account/portfolio/p"]').innerText.includes('2026.03.02 – 2026.05.31'), 'project dates missing')
  check(!/undefined|Invalid|2026/.test($('a[href="#account/portfolio/q"]').innerText), 'unknown dates invented')
  check(document.documentElement.scrollWidth <= document.documentElement.clientWidth, 'project picker overflow')
  $('a[href="#account"]').click()
  await until(() => $('[name=username]')?.value === '민지' && button('저장').disabled, 'discarded settings still dirty')
  location.hash = '#account/portfolio/missing'
  await until(() => $('[role=alert]'), 'missing project')
  check(!reads.length, 'unknown project requested')
  location.hash = '#account/portfolio'
  await until(() => !$('[role=alert]') && $('a[href="#account/portfolio/p"]'), 'return to picker')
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
  check(button('Word(.docx) 다운로드')?.disabled, 'empty Word download disabled')
  check(picks().length === 2 && !preview.querySelector('li'), 'no authorship or review requests in picks')
  picks()[0].click()
  await until(() => preview.innerText.includes('표지'), 'select result')
  check(!/https?:|internal|private|내부 메모|목차/.test(preview.textContent), 'masked live preview')
  check(preview.innerText.includes('팀 구성 · 2인') && preview.innerText.includes('민지') && preview.innerText.includes('지우'), 'team composition')
  const flat = preview.innerText.replace(/\s+/g, ' ')
  check(/01 기여 지표 .* 담당 할 일 02건 전체 3건 중 완료 1 진행 중 1 · 시작 전 0/.test(flat), 'assigned work KPI')
  check(/제출 산출물 01건 결과물 등록 1건 · 파일 첨부 0건/.test(flat), 'deliverable KPI')
  check(/동료 검토 이력 01건 검토 요청 0 · 승인 1/.test(flat), 'review KPI')
  check(/오프라인 기여 00건/.test(flat), 'offline KPI')
  check(flat.includes('01 프로젝트 배경') && flat.includes('02 내가 맡은 핵심 문제') && flat.includes('03 성과 요약') && flat.includes('대표 산출물'), 'case study layout')
  check(preview.querySelectorAll('.pf-page').length === 3, 'three-page case study')
  check(!/목차|면담|할 일 작성만/.test(preview.textContent), 'unselected records stay out of the document')
  picks()[1].click()
  await until(() => preview.innerText.includes('목차'), 'select approval')
  check(preview.innerText.includes('동료 검토·승인 이력') && preview.innerText.includes('검토 승인'), 'peer review table')
  const overflow = () => {
    const doc = document.documentElement
    if (doc.scrollWidth <= doc.clientWidth) return
    const culprits = [...document.querySelectorAll('*')]
      .filter(el => el.getBoundingClientRect().right > doc.clientWidth + 1)
      .slice(-4).map(el => `${el.tagName}.${el.className}`).join(' | ')
    throw Error(`overflow in preview ${width}px ${doc.scrollWidth}/${doc.clientWidth} :: ${culprits}`)
  }
  overflow()
  const remove = [...preview.querySelectorAll('li')].find(row => row.innerText.includes('목차'))
  button('빼기', remove).click()
  await until(() => !preview.innerText.includes('목차') && !picks()[1].checked, 'reversible selection')
  let printed
  window.print = () => { printed = $('body > .tp-coord-print')?.cloneNode(true) }
  button('선택한 1개 인쇄 / PDF 저장').click()
  check(printed?.textContent.includes('전시') && printed.textContent.includes('표지') && printed.textContent.includes('결과물 등록'), 'PDF content')
  check(printed.querySelectorAll('.pf-page').length === 3, 'printed page structure')
  check(printed.textContent.includes('Teampling Verified Portfolio') && printed.textContent.includes('팀플링 검증 포트폴리오') &&
    printed.textContent.includes('teampling.kro.kr') && printed.textContent.includes('PROJECT ID p') && printed.textContent.includes('동료 검토·승인 이력'), 'verification banner')
  check(!/https?:|internal|private|내부 메모|목차|면담|할 일 작성만/.test(printed.textContent) && !printed.querySelector('button,a,input'), 'PDF isolation')
  const printCSS = [...document.styleSheets].flatMap(sheet => [...sheet.cssRules])
    .filter(rule => rule instanceof CSSMediaRule && rule.conditionText === 'print').map(rule => [...rule.cssRules].map(r => r.cssText).join('')).join('')
  const style = document.createElement('style')
  style.textContent = printCSS
  document.head.append(style)
  check(!$('#root').getClientRects().length && $('.tp-coord-print').getClientRects().length, 'browser print exposes account')
  const paper = $('.tp-coord-print')
  check([...style.sheet.cssRules].some(rule => rule instanceof CSSPageRule && rule.selectorText === getComputedStyle(paper).page &&
    rule.style.getPropertyValue('size').toLowerCase().includes('a4')), 'portfolio must use a scoped A4 page')
  check(getComputedStyle($('li', paper)).breakInside === 'avoid', 'contribution row split across pages')
  check(getComputedStyle($('.pf-verified', paper)).breakInside === 'avoid', 'verification banner split across pages')
  check(getComputedStyle(paper).getPropertyValue('print-color-adjust') === 'exact', 'print colors preserved')
  check(getComputedStyle($('.pf-page', paper)).backgroundColor === 'rgb(250, 247, 242)' &&
    getComputedStyle($('.pf-verified', paper)).backgroundColor === 'rgb(30, 41, 59)', 'case study colors are faithful in print')
  style.remove()
  check($('.portfolio-period input').offsetWidth < 32 && $('.portfolio-period').offsetHeight >= 44, 'period control not touch-friendly')
  check(![...preview.querySelectorAll('button')].some(item => item.offsetHeight < 44), 'small preview touch targets')
  button('선택 해제').click()
  await until(() => !preview.querySelector('li') && !picks()[0].checked, 'clear selection')
  picks()[0].click()
  await until(() => preview.querySelector('li'), 'restore selection')
  check(preview.innerText.includes('「표지」 작업에 결과물을 등록했습니다.'), 'no grounded contribution draft')
  check(!/골목|internal|2026\.03\.02|결과와 변화/.test(preview.innerText), 'unrequested project fields or outcome')
  check($('[name=portfolioAction]').value.includes('표지'), 'draft not editable')
  check(button('팀원으로 입력'), 'missing optional project role')
  button('팀원으로 입력').click()
  await until(() => preview.innerText.includes('팀원'), 'actual project role not included')
  fill('portfolioAuthor', '편집자 me@example.test')
  await until(() => paper.textContent.includes('편집자') && !paper.textContent.includes('example'), 'author opt-in or masking')
  fill('portfolioAuthor', '')
  button('프로젝트 소개 불러오기').click()
  $('[name=portfolioPeriod]').click()
  await until(() => preview.innerText.includes('골목') && preview.innerText.includes('2026.03.02 – 2026.05.31'), 'opt-in project fields')
  check(!preview.innerText.includes('internal'), 'project brief URL leaked')
  fill('portfolioContext', '동네의 변화를 기록한 사진과 인터뷰를 한 권의 전시 도록으로 엮는 프로젝트입니다. https://private.test')
  fill('portfolioRole', '도록 편집과 표지 디자인')
  fill('portfolioAction', '사진의 촬영 시점을 기준으로 표지 시안을 나누고, 전시 주제가 드러나는 컷을 골라 제목과 배치했습니다. me@example.test')
  const technology = 'Node.js와 Next.js를 사용해 웹을 개발했습니다.'
  const relative = '[자료 [문서 `]`](docs(v2)?token=PRIVATE)](draft?key=PRIVATE)'
  fill('portfolioResult', `선정한 사진에 전시 제목과 기간을 넣은 표지 시안을 도록 편집용으로 전달했습니다. [문서](https://team.test/design(v2)?token=PRIVATE) ${relative} ${technology} 010-1234-5678`)
  await until(() => preview.innerText.includes('전달했습니다.'), 'edited narrative preview')
  button('선택한 1개 인쇄 / PDF 저장').click()
  check(/동네의 변화를[\s\S]*도록 편집과 표지 디자인[\s\S]*촬영 시점[\s\S]*전달했습니다\.[\s\S]*결과물 등록/.test(printed.textContent), 'printed story order')
  check(!/private|internal|010|example|목차|면담|할 일 작성만/.test(printed.textContent + preview.textContent), 'private story data leaked')
  for (const sheet of [printed, preview]) {
    check(!/token|PRIVATE|team\.test|docs\(v2\)|draft\?/.test(sheet.textContent), 'private link tail leaked')
    check(sheet.textContent.includes('전달했습니다. 문서 자료 문서 `]`'), 'link labels lost')
    check(sheet.textContent.includes(technology), 'technology names removed from story')
  }
  check(!writes.length && document.documentElement.scrollWidth <= document.documentElement.clientWidth, 'editor writes or overflow')
  if (width < 500) {
    const jump = button('PDF 미리보기로 이동')
    check(jump?.offsetHeight >= 44, 'no mobile jump to preview')
    jump.click()
    check(document.activeElement === preview && preview.getBoundingClientRect().top < innerHeight, 'preview not in focus')
  } else {
    check(button('선택한 1개 인쇄 / PDF 저장').getBoundingClientRect().bottom <= preview.getBoundingClientRect().bottom,
      'PDF save hidden below internal scroll')
  }
  if (location.search.includes('capture')) { if (width >= 500) window.scrollTo(0, 0); return }
  const unload = new Event('beforeunload', { cancelable: true })
  check(!window.dispatchEvent(unload), 'unsaved story not protected on reload')
  const previousConfirm = window.confirm
  await verifyDraftGuard()
  window.confirm = () => { prompts++; return false }
  $('.profile-portfolio a[href="#account/portfolio"]').click()
  await until(() => prompts === 2 && location.hash === '#account/portfolio/p/check', 'unsaved portfolio silently discarded')
  check($('[name=portfolioAction]').value.includes('촬영 시점'), 'cancelled exit lost edits')
  window.confirm = previousConfirm
  picks()[1].click()
  await until(() => preview.innerText.includes('목차'), 'added second record after editing')
  picks()[0].click()
  await until(() => !picks()[0].checked, 'removed first record after editing')
  check(!/표지 시안|촬영 시점|전달했습니다/.test(preview.textContent + paper.textContent), 'removed evidence in edited narrative')
  check($('[name=portfolioAction]').value.includes('촬영 시점') && button('수정한 글 반영'), 'draft lost after selection change')
  picks()[0].click()
  picks()[1].click()
  await until(() => paper.textContent.includes('촬영 시점') && !paper.textContent.includes('목차'), 'restore edits for original evidence')
  picks()[1].click()
  await until(() => !!button('수정한 글 반영'), 'selection mismatch prompt')
  fill('portfolioAction', '목차 초안 검토')
  picks()[1].click()
  await until(() => !picks()[1].checked, 'remove review')
  check(!paper.textContent.includes('목차'), 'editing a held draft silently reattached it to its previous evidence')
  fill('portfolioAction', '표지 사진 편집')
  button('수정한 글 반영').click()
  await until(() => paper.textContent.includes('표지 사진 편집'), 'explicit re-approval')
  await verifyRecords(preview, picks)
  // ---- Inline editing inside the 3-page Case Study + Word(.docx) download ----
  const printDoc = () => $('.tp-coord-print')
  await inlineEdit(preview, 'title', '웹 제목 https://private.test/x')
  check(preview.innerText.includes('웹 제목') && !preview.textContent.includes('private.test'), 'inline title masked on screen')
  check(printDoc().textContent.includes('웹 제목') && !printDoc().textContent.includes('private.test'), 'inline title masked in print')
  await inlineEdit(preview, 'title', '웹에서 고친 전시 제목')

  await inlineEdit(preview, 'background', '웹 문서에서 고친 배경 첫 줄\n둘째 줄 me@example.test https://private.test/brief 010-1234-5678')
  check(preview.innerText.includes('웹 문서에서 고친 배경 첫 줄') && preview.innerText.includes('둘째 줄'), 'inline background preview')
  check($('[name=portfolioContext]').value.includes('웹 문서에서 고친 배경 첫 줄') && $('[name=portfolioContext]').value.includes('me@example.test'), 'inline background syncs to form')
  check(preview.querySelector('.pf-lead')?.innerText.includes('웹 문서에서 고친 배경 첫 줄'), 'inline background updates lead')
  check(printDoc().textContent.includes('둘째 줄') && !/private\.test|example\.test|010/.test(preview.textContent + printDoc().textContent), 'inline background masked')

  await inlineEdit(preview, 'action', '웹에서 고친 핵심 문제 해결 me@example.test')
  check(preview.innerText.includes('웹에서 고친 핵심 문제 해결') && printDoc().textContent.includes('웹에서 고친 핵심 문제 해결'), 'inline action preview and print')
  check($('[name=portfolioAction]').value === '웹에서 고친 핵심 문제 해결 me@example.test', 'inline action syncs to form')
  check(!/example\.test/.test(preview.textContent + printDoc().textContent), 'inline action masked')

  await inlineEdit(preview, 'result', '첫 번째 성과 https://private.test\n- 두 번째 성과 Node.js와 Next.js')
  check(preview.innerText.includes('첫 번째 성과') && preview.innerText.includes('두 번째 성과 Node.js와 Next.js'), 'inline result checklist')
  check(printDoc().textContent.includes('첫 번째 성과') && printDoc().textContent.includes('두 번째 성과 Node.js와 Next.js'), 'inline result in print')
  check($('[name=portfolioResult]').value === '첫 번째 성과 https://private.test\n- 두 번째 성과 Node.js와 Next.js', 'inline result syncs to form')
  check(!/private\.test/.test(preview.textContent + printDoc().textContent), 'inline result masked')

  await inlineEdit(preview, 'card-title:result:x', '웹에서 고친 표지 제목 https://private.test')
  check(preview.innerText.includes('웹에서 고친 표지 제목') && printDoc().textContent.includes('웹에서 고친 표지 제목'), 'inline card title preview and print')
  check(preview.querySelector('.pf-appr')?.innerText.includes('웹에서 고친 표지 제목') && printDoc().querySelector('.pf-appr')?.innerText.includes('웹에서 고친 표지 제목'), 'inline card title in review table')
  check(!/private\.test/.test(preview.textContent + printDoc().textContent), 'inline card title masked')

  await inlineEdit(preview, 'card-summary:result:x', '웹에서 고친 기여 요약입니다. me@example.test')
  check(preview.innerText.includes('웹에서 고친 기여 요약입니다.') && printDoc().textContent.includes('웹에서 고친 기여 요약입니다.'), 'inline card summary preview and print')
  check(!/example\.test/.test(preview.textContent + printDoc().textContent), 'inline card summary masked')

  check(printDoc().querySelectorAll('input,textarea,button,a,[data-pf-edit],.pf-editable,.pf-editable-block,.pf-editing,.pf-editing-block,.pf-inline-input,.pf-inline-hint').length === 0, 'print copy has no inline editors or hints')
  let printedAfterEdits
  window.print = () => { printedAfterEdits = $('body > .tp-coord-print')?.cloneNode(true) }
  button('선택한 1개 인쇄 / PDF 저장').click()
  check(printedAfterEdits?.textContent.includes('웹에서 고친 전시 제목') && printedAfterEdits.textContent.includes('웹에서 고친 표지 제목') &&
    printedAfterEdits.textContent.includes('웹에서 고친 기여 요약입니다.') && !printedAfterEdits.querySelector('input,textarea,button,[data-pf-edit],.pf-editable,.pf-inline-hint'), 'PDF print reflects inline edits cleanly')

  $('[data-pf-edit="title"]', preview).click()
  const inlineDuringPrint = await until(() => $('[data-pf-edit-input="title"]', preview), 'inline editor before print CSS check')
  const style2 = document.createElement('style')
  style2.textContent = printCSS
  document.head.append(style2)
  check(getComputedStyle(inlineDuringPrint).display === 'none', 'print CSS hides inline editor')
  check(getComputedStyle($('.pf-inline-hint')).display === 'none', 'print CSS hides inline hint')
  style2.remove()
  inlineDuringPrint.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }))
  await until(() => !$('[data-pf-edit-input="title"]', preview), 'Escape closes inline editor')
  overflow()

  let capturedBlob = null, capturedName = '', capturedHref = ''
  const originalCreate = URL.createObjectURL
  const originalRevoke = URL.revokeObjectURL
  const originalAnchorClick = HTMLAnchorElement.prototype.click
  URL.createObjectURL = blob => { capturedBlob = blob; return 'blob:portfolio-docx-test' }
  URL.revokeObjectURL = () => {}
  HTMLAnchorElement.prototype.click = function () { if (this.download) { capturedName = this.download; capturedHref = this.href } else originalAnchorClick.call(this) }
  try {
    const word = button('Word(.docx) 다운로드')
    check(word && !word.disabled, 'Word download button enabled')
    word.click()
    const blob = await until(() => capturedBlob, 'Word download blob')
    check(capturedName === '웹에서 고친 전시 제목_Teampling_포트폴리오.docx', `Word download name: ${capturedName}`)
    check(capturedHref === 'blob:portfolio-docx-test', 'Word download link href')
    check(blob.type === 'application/vnd.openxmlformats-officedocument.wordprocessingml.document', 'Word download mime')
    const buffer = await blob.arrayBuffer()
    const bytes = new Uint8Array(buffer)
    check(bytes[0] === 0x50 && bytes[1] === 0x4b && bytes.length > 4000, `Word download zip ${bytes.length} bytes`)
    // The ZIP package carries the standard WordprocessingML parts. The Node unit test unzips the
    // same builder and checks every edited paragraph/table inside word/document.xml.
    for (const entry of ['[Content_Types].xml', 'word/document.xml', 'word/styles.xml', '_rels/.rels', 'docProps/core.xml']) {
      check(bytesInclude(buffer, entry), `Word zip entry missing: ${entry}`)
    }
  } finally {
    URL.createObjectURL = originalCreate
    URL.revokeObjectURL = originalRevoke
    HTMLAnchorElement.prototype.click = originalAnchorClick
  }
  await until(() => !button('Word(.docx) 다운로드')?.disabled, 'Word download button ready again')
  window.confirm = previousConfirm
  location.hash = '#account/portfolio/q'
  await until(() => $('.tp-coord-picks')?.innerText.includes('독서 기록'), 'project change')
  check(prompts === 3, 'accepted project change did not prompt exactly once')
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
