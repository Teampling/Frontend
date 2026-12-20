import assert from 'node:assert/strict'
import test from 'node:test'
import { createRequire } from 'node:module'
import { build } from 'esbuild'
import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'

const { outputFiles } = await build({
  stdin: { contents: `
    export { TaskView } from './src/tasks/TaskView'
    export { TaskEditor } from './src/tasks/TaskEditor'
    export { AppShell } from './src/app/AppShell'
    export { HomeDashboard, NewTask } from './src/app/HomeDashboard'
    export { ProfilePage } from './src/profile/ProfilePage'
    export { ProjectList } from './src/projects/ProjectList'
    export { TeamInvites } from './src/projects/TeamInvites'
    export { ProjectSettings } from './src/projects/ProjectSettings'
  `, resolveDir: process.cwd() },
  bundle: true, write: false, platform: 'node', format: 'cjs', packages: 'external',
  jsx: 'automatic', loader: { '.css': 'empty' }, define: { 'import.meta.env': '{}' },
  plugins: [{ name: 'member', setup(builder) {
    builder.onResolve({ filter: /\/AuthProvider$/ }, () => ({ path: 'member', namespace: 'fixture' }))
    builder.onLoad({ filter: /.*/, namespace: 'fixture' }, () => ({
      contents: `export const useAuth = () => ({ member: { id: 'me', username: '민', email: 'min@example.test' } })`,
    }))
  } }],
})
const mod = { exports: {} }
new Function('module', 'exports', 'require', outputFiles[0].text)(mod, mod.exports, createRequire(import.meta.url))
const ui = mod.exports
const project = { id: 'p', name: '디자인', leader_id: 'me', member_records: [{ id: 'me', username: '민' }] }
const today = '2026-12-14'
const entry = (number, changes) => ({ project, task: { id: 't' + number, work_number: number,
  title: '포스터 인쇄', status: '진행 중', due: today, assignee_ids: ['me'], ...changes } })
const render = (component, props) => renderToStaticMarkup(createElement(component, props))
function collection({ query = '', status = '', view = 'board', entries, lane = '시작 전', panel = '' }) {
  const state = { view, filters: { query, status, relation: 'all', member: '' }, lane, 'calendar-date': today }
  globalThis.sessionStorage = { getItem: key => JSON.stringify(state[key.split('/-').at(-1)]) ?? null }
  return render(ui.TaskView, { project, entries })
}

test('search keeps the current view and filters; exact #number and title search compose', () => {
  const entries = [entry(5, { review_status: 'requested' }), entry(50, { status: '완료' })]
  const html = collection({ query: '인쇄', entries })
  assert.match(html, /검색 결과 2건/)
  assert.match(html, /칸반 보드/)
  assert.match(html, /검색: 인쇄 ×/)
  const filtered = collection({ query: '인쇄', status: '시작 전', entries })
  assert.match(filtered, /검색 결과 0건/)
  assert.match(filtered, /검색어와 일치하는 할 일이 없어요/)
  for (const view of ['board', 'list']) {
    const result = collection({ query: '#5 인쇄', entries, view })
    assert.match(result, /검색 결과 1건/)
    assert.match(result, /href="#project\/p\/work\/t5"/)
    assert.doesNotMatch(result, /work\/t50/)
  }
  const restored = collection({ query: '', entries, lane: '완료' })
  assert.match(restored, /data-board-status="완료" data-active="true"/)
})

test('unmatched search shows the count, an empty state and clear actions', () => {
  const html = collection({ query: '#17', entries: [entry(5)] })
  assert.match(html, /검색 결과 0건/)
  assert.match(html, /검색어와 일치하는 할 일이 없어요/)
  assert.doesNotMatch(html, /role="table"/)
  assert.equal((html.match(/class="st-empty"/g) ?? []).length, 1)
  assert.match(html, /검색: #17 ×/)
  assert.match(html, /검색 해제/)
})
test('review stays prominent while authorized non-final stage moves work in board, list, calendar and search', t => {
  t.mock.timers.enable({ apis: ['Date'], now: Date.parse(`${today}T00:30:00+09:00`) })
  for (const { view, query } of [{ view: 'board' }, { view: 'list' }, { view: 'cal' }, { view: 'board', query: '#5' }]) {
    for (const [review_status, summary, next] of [
      ['requested', /검토 대기/, /승인 후에만 완료/],
      ['changes', /수정 요청/, /다시 검토를 요청/],
    ]) {
      const props = { view, query }
      const html = collection({ ...props, entries: [entry(5, { review_status, reviewer_id: 'me', due: today })] })
      const row = html.match(/<article[^>]*>.*?<\/article>/s)?.[0] ?? ''
      assert.match(row, summary)
      assert.match(row, next)
      assert.match(row, /href="#project\/p\/work\/t5"/)
      if (review_status === 'requested') assert.match(row, /검토하러 가기/)
      assert.doesNotMatch(row, /완료로 이동/)
      const stages = row.match(/<select[^>]*aria-label="포스터 인쇄 진행 단계"[^>]*>(.*?)<\/select>/s)?.[1] ?? ''
      assert.match(stages, /<option value="할 일">시작 전으로 이동<\/option>/)
      assert.match(stages, /<option value="진행 중" selected="">진행 중<\/option>/)
      assert.doesNotMatch(stages, /value="완료"/)
      const reviewerOnly = collection({ ...props, entries: [entry(5, { assignee_ids: ['other'], review_status, reviewer_id: 'me', due: today })] })
      assert.doesNotMatch(reviewerOnly, /aria-label="포스터 인쇄 진행 단계"/)
    }
  }
})

test('new task shows the schedule and assignee picker in place instead of collapsing them', () => {
  const html = render(ui.TaskEditor, { project })
  assert.equal((html.match(/한국 시간 기준/g) ?? []).length, 1)
  assert.doesNotMatch(html, /<summary>(담당자 선택|시작일)/)
  assert.equal((html.match(/<details/g) ?? []).length, 1)
  assert.match(html, /<details class="tp-prerequisite-picker"><summary>먼저 끝낼 일/)
  assert.match(html, /<div class="st-schedule"[^>]*>[\s\S]*<label>시작일<input[^>]*name="start"/)
  assert.match(html, /<label>마감일 \(필수\)<input[^>]*name="due"/)
  assert.ok(html.indexOf('name="start"') < html.indexOf('name="due"'))
  assert.match(html, /담당자 검색[\s\S]*type="checkbox"/)
  assert.equal((html.match(/디자인/g) ?? []).length, 0)
})

test('home distinguishes review due today from assigned work and never renders the same task twice', () => {
  const review = entry(5, { title: '인쇄본 검토', assignee_ids: ['other'], review_status: 'requested', reviewer_id: 'me' })
  const props = { projects: [project], mine: [review], memberId: 'me', today, notices: [] }
  const html = render(ui.HomeDashboard, props)
  assert.match(html, /오늘 내가 검토할 일 1개/)
  assert.match(html, /오늘 마감하는 내 담당 일이 없어요/)
  assert.match(html, /검토 대기/)
  assert.match(html, /보기 기준/)
  assert.match(html, /내가 부탁한 일/)
  assert.match(html, /점 하나가 그날 마감하는 할 일 하나/)
  assert.equal((html.match(/인쇄본 검토/g) ?? []).length, 1)
  const assigned = render(ui.HomeDashboard, { ...props, mine: [{ ...review, task: { ...review.task, assignee_ids: ['me'] } }] })
  assert.equal((assigned.match(/인쇄본 검토/g) ?? []).length, 1)
  assert.match(assigned, /오늘 내가 검토할 일 1개/)
  assert.match(assigned, /위의 검토할 일 외에 오늘 마감하는 내 담당 일이 없어요/)
})

function homeOn(day, mine) {
  const previous = globalThis.sessionStorage
  globalThis.sessionStorage = { getItem: key => key === `teampling-navigation-desk-date-me-${today}` ? JSON.stringify(day) : null }
  try {
    return render(ui.HomeDashboard, { projects: [project], mine, memberId: 'me', today, notices: [] })
  } finally { globalThis.sessionStorage = previous }
}

test('home deadline headings describe the actual disjoint ranges around the selected day', () => {
  const mine = [18, 17, 16, 15, 14, 13, 12, 11, 10].map(n => entry(n, { due: `2026-12-${n}` }))
  mine.push(entry(99, { due: '2026-12-15', status: '완료' }), entry(98, { due: '' }))
  const overdue = ['기한이 지난 일 · 4개', [10, 11, 12, 13]]
  for (const [day, start, groups] of [
    [14, '내일 12월 15일 (화)부터', [['오늘 마감', [14]], overdue, ['다가오는 마감', [15, 16, 17, 18]]]],
    [11, '오늘 12월 14일 (월)부터', [['12월 11일 (금) 마감', [11]], ['12월 12일 (토)부터 어제까지 마감 · 2개', [12, 13]], ['다가오는 마감', [14, 15, 16, 17, 18]]]],
    [17, '12월 18일 (금)부터', [['12월 17일 (목) 마감', [17]], overdue, ['오늘부터 12월 16일 (수)까지 마감 · 3개', [14, 15, 16]], ['다가오는 마감', [18]]]],
    [15, '12월 16일 (수)부터', [['12월 15일 (화) 마감', [15]], overdue, ['오늘 마감 · 1개', [14]], ['다가오는 마감', [16, 17, 18]]]],
    [12, '오늘 12월 14일 (월)부터', [['12월 12일 (토) 마감', [12]], ['어제 마감 · 1개', [13]], ['다가오는 마감', [14, 15, 16, 17, 18]]]],
  ]) {
    const html = homeOn(`2026-12-${day}`, mine).split('class="desk-columns"')[1].split('<aside>')[0]
    const sections = html.split(/<h[23][^>]*>/).slice(1)
    assert.deepEqual(sections.map(section => [section.split('</h')[0],
      [...section.matchAll(/href="#project\/p\/work\/t(\d+)"/g)].map(match => Number(match[1]))]), groups, `selected ${day}`)
    assert.ok(sections.at(-1).includes(start), start)
    assert.match(sections.at(-1), /href="#tasks\/all"/)
  }
  assert.match(homeOn(today, []), /내일부터 마감하는 내 담당 일이 없어요/)
  assert.match(homeOn('2026-12-31', []), /2027년 1월 1일 \(금\)부터 마감하는 내 담당 일이 없어요/)
})

test('workspace navigation takes users to a fresh all-related-work view', () => {
  const html = render(ui.AppShell, { projects: [], name: '민', active: 'home', route: '#home' })
  const links = html.match(/<nav class="mobile-nav".*?<\/nav>/s)?.[0]
  assert.match(links, /href="#home"[^>]*>.*?홈<\/a>/)
  assert.match(links, /href="#tasks\/all"[^>]*>.*?내 할 일<\/a>/)
  assert.match(links, /href="#account"[^>]*>.*?내 정보<\/a>/)
})

test('first-use and assigned-empty task views give different next steps', () => {
  globalThis.sessionStorage = { getItem: () => null }
  const props = { entries: [], reload: async () => {} }
  const shell = projects => render(ui.AppShell, { projects, name: '민', active: 'tasks', route: '#tasks', children: createElement(ui.TaskView, props) })
  assert.match(shell([]), /참여 중인 프로젝트가 없어요.*?#projects\/new/s)
  assert.match(shell([project]), /내가 맡은 할 일이 없어요.*?팀 할 일 보기/s)
  assert.doesNotMatch(shell([]), /조건에 맞는 할 일이 없어요/)
})

test('invite accepts an existing account email and explains the signup alternative before sending', () => {
  const html = render(ui.TeamInvites, { project, open: true })
  assert.match(html, /가입한 이메일로 초대/)
  assert.match(html, /아직 가입하지 않았다면/)
  assert.match(html, /받는 사람 확인/)
  assert.doesNotMatch(html, /7일|회원 찾기|초대를 보냈어요/)
})

test('destructive action explains scope without promising restoration', () => {
  const html = render(ui.ProjectSettings, { project })
  assert.match(html, /삭제 전 확인/)
  assert.match(html, /대기 중인 초대는 취소/)
  assert.match(html, /이 화면에서 되돌릴 수 없어요/)
  assert.doesNotMatch(html, /팀장이 서버에서 프로젝트를 복구/)
})

test('signed-in contact describes what actually opens', () => {
  const html = render(ui.AppShell, { projects: [], name: '민', active: 'account', route: '#account' })
  assert.match(html, /문의 및 삭제 요청/)
  assert.doesNotMatch(html, /진행 예시 보기/)
  const footer = html.match(/<footer class="workspace-footer">[\s\S]*?<\/footer>/)[0]
  assert.match(footer, /함께 만드는 팀 프로젝트 공간/)
  assert.match(footer, /개인정보 처리 안내[\s\S]*문의하기[\s\S]*맨 위로/)
  assert.match(footer, /© 2026 Teampling/)
  assert.doesNotMatch(footer, /대학생 팀 프로젝트 워크스페이스/)
  assert.match(footer, /<dialog[^>]*class="privacy-dialog"/)
  assert.doesNotMatch(footer, /<details/)
})

test('first project, profile and project list expose their next actions and rules', () => {
  globalThis.sessionStorage = { getItem: () => null }
  const first = render(ui.HomeDashboard, { projects: [], mine: [], memberId: 'me', today, notices: [] })
  assert.match(first, /새 프로젝트 만들기/)
  assert.match(first, /초대 알림 확인하기/)
  assert.match(render(ui.NewTask, { projects: [], reload: async () => {} }), /새 프로젝트 만들기/)
  const profile = render(ui.ProfilePage, {})
  assert.match(profile, /내 정보/)
  assert.match(profile, /소속 \(선택\)/)
  assert.match(profile, /JPG·PNG·WebP·GIF, 5MB 이하/)
  assert.match(profile, /로그인과 초대에 쓰는 이메일이라 여기서는 바꿀 수 없어요/)
  assert.match(profile, /바꾼 내용이 없어요/)
  assert.match(profile, /계정 삭제 방법 보기/)
  globalThis.location = { hash: '#projects' }
  const list = render(ui.ProjectList, { projects: [{ ...project, description: '포스터 제작', due: '2026-12-25', favorite: true }], reload: async () => {}, onOpen: () => {}, headingRef: { current: null } })
  assert.match(list, /추천순 \(고정·최근 방문 먼저\)/)
  assert.match(list, /포스터 제작/)
  assert.match(list, /프로젝트 종료 12월 25일 \(금\)/)
  assert.match(list, /디자인 고정 해제/)
})

test('home week strip counts overflow and the previous-week button points left', () => {
  globalThis.sessionStorage = { getItem: () => null }
  const mine = Array.from({ length: 6 }, (_, index) => entry(index + 1))
  const html = render(ui.HomeDashboard, { projects: [project], mine, memberId: 'me', today, notices: [] })
  assert.match(html, /\+2/)
  assert.match(html, /aria-label="이전 주"><svg[^>]*><path d="M15 5l-7 7 7 7"/)
})

test('weekends, a visible review queue, and persistent help are discoverable without opening a menu', () => {
  const mine = [entry(1), entry(2)].map(({ task }) => ({ project, task: { ...task, review_status: 'requested', reviewer_id: 'me' } }))
  const html = render(ui.HomeDashboard, { projects: [project], mine, memberId: 'me', today, notices: [] })
  assert.match(html, /data-weekday="sun"/)
  assert.match(html, /data-weekday="sat"/)
  assert.doesNotMatch(html, /<details class="review-inbox-list"/)
  assert.match(html, /#project\/p\/work\/t1/)
  assert.match(html, /#project\/p\/work\/t2/)
  const shell = render(ui.AppShell, { projects: [], name: '민', active: 'projects', route: '#projects' })
  assert.match(shell, /<footer[^>]*>[\s\S]*개인정보 처리 안내[\s\S]*맨 위로/)
})

test('profile editing and account actions are separate from portfolio navigation', () => {
  const html = render(ui.ProfilePage, {})
  assert.match(html, /href="#account\/portfolio"/)
  assert.doesNotMatch(html.match(/<form[\s\S]*?<\/form>/)[0], /기여 포트폴리오|로그아웃/)
  assert.match(html, /변경 취소/)
  assert.match(html, /사진 변경/)
})
