import { createRoot } from 'react-dom/client'
import { replaceSession } from '../../src/api/client'
import { ProjectPage } from '../../src/projects/ProjectPage'
import '../../src/styles.css'

const pause = ms => new Promise(resolve => setTimeout(resolve, ms))
const $ = (selector, root = document) => root.querySelector(selector)
const visible = el => el?.getClientRects().length > 0
const check = (ok, message) => { if (!ok) throw Error(message) }
const until = async (test, message) => {
  for (let i = 0; i < 140; i++) { const value = test(); if (value) return value; await pause(20) }
  throw Error(message)
}
const errors = []
addEventListener('error', event => errors.push(event.message))
addEventListener('unhandledrejection', event => errors.push(String(event.reason)))
console.error = (...args) => errors.push(args.join(' '))
window.fixtureMember = { member: { id: 'owner', username: '정욱' } }
replaceSession({ access_token: 'fixture', refresh_token: 'fixture' })
const width = Number(new URL(location.href).searchParams.get('width'))

const people = [['owner', '정욱'], ['mario', '마리오'], ['luigi', '루이지'], ['yoshi', '요시']]
  .map(([id, username]) => ({ id, username }))
const day = '2026-12-18T00:00:00+09:00'
const baseTask = { author_id: 'mario', all_day: true, start_date: '2026-12-08T00:00:00+09:00', end_date: day, due: '2026-12-18' }
const tasks = [
  { ...baseTask, id: 'w', work_number: 19, title: '매칭 결과 홈 화면 개발', detail: '3주차 시안(v2) 기준으로 홈 화면을 구현합니다.\n\n- 추천 조 카드 3개 → \'더 보기\'로 5개씩 추가\n- 필터: 요일·시간대 (학과 필터는 2차)\n- 빈 상태: 후보 0건일 때 \'모집 중인 조 보기\' 노출\n- 접수는 항상 추천 이유 문장과 함께 표시',
    assignee_ids: ['luigi'], status: '완료', review_status: 'approved', attachment_count: 2, comment_count: 0 },
  { ...baseTask, id: 'w2', work_number: 17, title: '매칭 스코어링 설계 문서', detail: '매칭 점수 산식을 문서로 확정합니다.', assignee_ids: ['mario'], status: '진행 중' },
  { ...baseTask, id: 'w3', work_number: 12, title: '사용자 인터뷰 12명 · 설문 87건 정리', detail: '1주차 조사 결과를 정리합니다.', assignee_ids: ['yoshi'], status: '진행 중' },
  { ...baseTask, id: 'w4', work_number: 21, title: '프로필 태그 선택 화면', detail: '관심 분야 태그를 고르는 화면입니다.', assignee_ids: ['luigi'], status: '할 일' },
]
const project = { id: 'p', name: '스터디브릿지 — 캠퍼스 스터디 매칭 MVP', description: '캠퍼스 스터디 매칭 서비스', due: '2026-12-31', favorite: true,
  leader_id: 'owner', members: [], member_records: people, invitations: [], notices: [], rooms: [], tasks }
const workDto = { ...tasks[0], state: 'done', review_status: 'approved', reviewer_id: 'luigi', project_id: 'p' }
const events = [
  { id: 'e3', kind: 'approve', actor_id: 'luigi', body: '', reviewer_id: 'luigi', created_at: '2026-12-16T02:02:00Z' },
  { id: 'e2', kind: 'request', actor_id: 'mario', body: '', reviewer_id: 'luigi', attachment_id: 'f2', filename: '매칭결과_홈_시안_v2.png', content_type: 'image/png', created_at: '2026-12-16T01:30:00Z' },
  { id: 'e1', kind: 'attachment', actor_id: 'mario', body: '', attachment_id: 'f1', filename: '매칭결과_홈_시안_v1.png', content_type: 'image/png', created_at: '2026-12-16T01:00:00Z' },
  { id: 'e0', kind: 'attachment', actor_id: 'mario', body: '', attachment_id: 'f2', filename: '매칭결과_홈_시안_v2.png', content_type: 'image/png', created_at: '2026-12-16T01:29:00Z' },
]
const png = Uint8Array.from(atob('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+X6ioAAAAASUVORK5CYII='), x => x.charCodeAt(0))
window.fetch = async (url, init) => {
  const path = new URL(url, location.href).pathname
  await pause(12)
  if (init?.signal?.aborted) throw new DOMException('Aborted', 'AbortError')
  if (path === '/api/project/p/work/w') return Response.json({ data: workDto })
  if (path === '/api/project/p/work/w/activity') return Response.json({ data: { events, checklist: [], review_request_id: null } })
  if (path === '/api/project/p/work/w/revisions') return Response.json({ data: [] })
  if (path === '/api/project/p/coordination') return Response.json({ data: {
    works: [workDto, { id: 'before', title: '설문 원본 취합', state: 'doing', assignee_ids: ['yoshi'] }],
    people: people.map(({ id, username }) => ({ id, name: username })), requests: [], offline: [], evidence: [],
    dependencies: [{ work_id: 'w', upstream_id: 'before' }] } })
  if (path === '/api/project/p/submission') return Response.json({ data: { plan: null, revision: 1, members: [], can_edit: false,
    can_report: false, can_download: false, ready: false, snapshot: '', candidates: [], checks: [], report: null } })
  if (path.includes('/attachments/')) return new Response(png, { headers: { 'Content-Type': 'image/png' } })
  console.error('Unmapped fetch:', path)
  return Response.json({}, { status: 500 })
}

const resource = data => ({ data, loading: false, error: '', refresh: async () => {} })
const root = createRoot($('#root'))
root.render(<div className="shell studio" data-area="projects">
  <header className="topbar">
    <a href="#home"><span className="studio-brand">Teampling</span></a>
    <nav className="studio-nav" aria-label="주 메뉴">
      <a href="#home">오늘</a><a href="#projects" className="active" aria-current="page">프로젝트</a>
      <a href="#tasks/all">모든 할 일</a><a href="#chat">채팅</a>
    </nav>
    <div className="topbar-actions"><a className="topbar-profile" href="#account" aria-label="정욱 프로필"><span className="avatar">정</span></a></div>
  </header>
  <main tabIndex={-1}>
    <ProjectPage project={project} tab="work" detail="w" returnTo="#project/p/work" photo="" onOpen={() => {}}
      reload={async () => {}} tasks={resource(tasks)} members={resource(people)} notices={resource([])}
      refreshProjects={async () => {}} removeProjectFromList={async () => {}} refreshAfterMemberRemoval={async () => {}} />
  </main>
  <nav className="mobile-nav" aria-label="모바일 주 메뉴"><a href="#home">홈</a><a href="#projects" className="active">프로젝트</a><a href="#tasks/all">내 할 일</a><a href="#chat">채팅</a></nav>
</div>)

function rectsOverlap(a, b) {
  return a.left < b.right - 0.5 && b.left < a.right - 0.5 && a.top < b.bottom - 0.5 && b.top < a.bottom - 0.5
}
async function verify() {
  check(innerWidth === width, `Expected viewport ${width}, got ${innerWidth}`)
  await until(() => $('.tp-task-tabs') && $('.tp-task-summary')?.innerText.includes('진행 단계')
    && $('.tp-task-summary')?.innerText.includes('제출 조건') && $('.tp-task-summary')?.innerText.includes('먼저 끝낼 일'), 'Task detail did not finish loading')
  await until(() => $('.tp-next-action') || $('.tp-task-state')?.textContent === '완료', 'Next action did not settle')
  const tabs = [...document.querySelectorAll('.tp-task-tabs [role=tab]')]
  check(tabs.length === 4, 'Expected four detail tabs')
  const tablist = $('.tp-task-tabs')
  const listBox = tablist.getBoundingClientRect()
  const boxes = tabs.map(tab => tab.getBoundingClientRect())
  for (let i = 0; i < tabs.length; i++) {
    check(boxes[i].left >= listBox.left - 0.5 && boxes[i].right <= listBox.right + 0.5, `Tab ${i} escapes the tab bar at ${width}px`)
    check(tabs[i].scrollWidth <= tabs[i].clientWidth + 1, `Tab ${i} text overflows its button at ${width}px`)
    for (let j = i + 1; j < tabs.length; j++) check(!rectsOverlap(boxes[i], boxes[j]), `Tabs ${i} and ${j} overlap at ${width}px`)
  }
  check(tablist.scrollWidth <= tablist.clientWidth + 1, `Tab bar overflows at ${width}px`)
  check(document.documentElement.scrollWidth <= innerWidth + 1, `Page overflows horizontally at ${width}px`)
  const main = $('.tp-detail-main').getBoundingClientRect()
  const summary = $('.tp-task-summary').getBoundingClientRect()
  const detail = $('.st-detail').getBoundingClientRect()
  const space = $('.project-space').getBoundingClientRect()
  const nav = $('.inspect-work > nav')
  const navHidden = !visible(nav)
  const summaryStyle = getComputedStyle($('.tp-task-summary'))
  const twoColumn = summary.left >= main.right - 0.5
  const stacked = summary.top >= main.bottom - 0.5
  check(twoColumn || stacked, `Workspace is neither two columns nor stacked at ${width}px`)
  if (width <= 1339) {
    check(navHidden, `Task list should be hidden while reading a detail at ${width}px`)
    check(detail.width >= space.width - 2, `Detail does not use the full workspace width at ${width}px`)
  } else {
    check(!navHidden, `Task list should stay beside the detail at ${width}px`)
    check(detail.left >= nav.getBoundingClientRect().right - 0.5, 'Detail overlaps the task list')
  }
  if (twoColumn) {
    check(summaryStyle.position === 'sticky', 'Two-column summary is not sticky')
    check(main.width >= 380, `Main column is too narrow (${Math.round(main.width)}px) at ${width}px`)
    check(summary.left >= main.right, 'Summary overlaps main column')
  } else {
    check(summaryStyle.position === 'static', 'Stacked summary should not be sticky')
  }
  if (width === 390) check(stacked, 'Mobile detail should stack the summary below the main column')
  if (width >= 980) check(twoColumn, `Detail pane should show two columns at ${width}px`)
  check(!$('.st-detail details'), 'Task detail contains vertical disclosures')
  check(!errors.length, errors.join('; '))
  if (location.search.includes('capture=')) { document.title = 'CAPTURE'; return }
  tabs[2].focus()
  check(document.activeElement === tabs[2], 'Tabs are not focusable')
  parent.report('PASS', JSON.stringify({ width, tabs: boxes.map(b => Math.round(b.width)), main: Math.round(main.width),
    summary: Math.round(summary.width), twoColumn, navHidden, detail: Math.round(detail.width) }))
}
verify().catch(error => parent.report('FAIL', `${error.message}: ${errors.join('; ')} / ${document.body.innerText.slice(-300)}`))