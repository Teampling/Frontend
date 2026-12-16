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
    export { HomeDashboard } from './src/app/HomeDashboard'
    export { TeamInvites } from './src/projects/TeamInvites'
    export { ProjectSettings } from './src/projects/ProjectSettings'
    export { PublicGuide } from './src/app/PublicGuide'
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

test('search spans every lane, even with a saved status; exact #number and title search compose', () => {
  const entries = [entry(5, { review_status: 'requested' }), entry(50, { status: '완료' })]
  const html = collection({ query: '인쇄', status: '시작 전', entries })
  assert.match(html, /검색 결과 2건/)
  assert.match(html, /role="table"/)
  assert.doesNotMatch(html, /칸반 보드|할 일이 없어요|상태별 할 일/)
  for (const view of ['board', 'cal', 'list']) {
    const result = collection({ query: '#5 인쇄', entries, view })
    assert.match(result, /검색 결과 1건/)
    assert.match(result, /href="#project\/p\/work\/t5"/)
    assert.doesNotMatch(result, /work\/t50/)
  }
  const restored = collection({ query: '', entries, lane: '완료' })
  assert.match(restored, /data-board-status="완료" data-active="true"/)
})

test('unmatched search replaces the entire board with one result and one clear action', () => {
  const html = collection({ query: '#17', entries: [entry(5)] })
  assert.match(html, /검색 결과 0건/)
  assert.doesNotMatch(html, /칸반 보드|상태별 할 일|role="table"/)
  assert.equal((html.match(/class="st-empty"/g) ?? []).length, 1)
  assert.equal((html.match(/<button[^>]*>[^<]*(?:×|해제|초기화)/g) ?? []).length, 1)
})
test('review stays prominent while authorized non-final stage moves work in board, list, calendar and search', () => {
  for (const { view, query } of [{ view: 'board' }, { view: 'list' }, { view: 'cal' }, { view: 'board', query: '#5' }]) {
    for (const [review_status, summary, next] of [
      ['requested', /확인 기다리는 중/, /승인 후에만 완료/],
      ['changes', /수정 필요/, /다시 확인을 요청/],
    ]) {
      const props = { view, query }
      const html = collection({ ...props, entries: [entry(5, { review_status, reviewer_id: 'me' })] })
      const row = html.match(/<article[^>]*>.*?<\/article>/s)?.[0] ?? ''
      assert.match(row, summary)
      assert.match(row, next)
      assert.match(row, /href="#project\/p\/work\/t5"/)
      if (review_status === 'requested') assert.match(row, /확인하러 가기/)
      assert.doesNotMatch(row, /검토 대기|완료로 이동/)
      const stages = row.match(/<select[^>]*aria-label="포스터 인쇄 진행 단계"[^>]*>(.*?)<\/select>/s)?.[1] ?? ''
      assert.match(stages, /<option value="할 일">시작 전으로 이동<\/option>/)
      assert.match(stages, /<option value="진행 중" selected="">진행 중<\/option>/)
      assert.doesNotMatch(stages, /value="완료"/)
      const reviewerOnly = collection({ ...props, entries: [entry(5, { assignee_ids: ['other'], review_status, reviewer_id: 'me' })] })
      assert.doesNotMatch(reviewerOnly, /aria-label="포스터 인쇄 진행 단계"/)
    }
  }
})

test('new task puts the start and timezone in one disclosure and keeps due date visible', () => {
  const html = render(ui.TaskEditor, { project })
  assert.equal((html.match(/서울 기준/g) ?? []).length, 1)
  assert.match(html, /<details[^>]*><summary>시작일.*?name="start".*?<\/details>/s)
  assert.ok(html.indexOf('name="due"') < html.indexOf('name="start"'))
  assert.equal((html.match(/디자인/g) ?? []).length, 0)
})

test('home distinguishes review due today from assigned work and never renders the same task twice', () => {
  const review = entry(5, { title: '인쇄본 검토', assignee_ids: ['other'], review_status: 'requested', reviewer_id: 'me' })
  const props = { projects: [project], mine: [review], memberId: 'me', today, notices: [] }
  const html = render(ui.HomeDashboard, props)
  assert.match(html, /오늘 내가 확인할 일 1개/)
  assert.match(html, /오늘 마감하는 내 담당 일이 없어요/)
  assert.match(html, /확인 기다리는 중/)
  assert.equal((html.match(/인쇄본 검토/g) ?? []).length, 1)
  const assigned = render(ui.HomeDashboard, { ...props, mine: [{ ...review, task: { ...review.task, assignee_ids: ['me'] } }] })
  assert.equal((assigned.match(/인쇄본 검토/g) ?? []).length, 1)
  assert.match(assigned, /오늘 내가 확인할 일 1개/)
  assert.match(assigned, /위의 확인할 일 외에 오늘 마감하는 내 담당 일이 없어요/)
})

test('workspace navigation takes users to a fresh all-related-work view', () => {
  const html = render(ui.AppShell, { projects: [], name: '민', active: 'home', route: '#home' })
  const links = html.match(/<nav class="mobile-nav".*?<\/nav>/s)?.[0]
  assert.match(links, /href="#home"[^>]*>.*?오늘<\/a>/)
  assert.match(links, /href="#tasks\/all"[^>]*>.*?모든 할 일<\/a>/)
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

test('public example and signed-in contact describe what actually opens', () => {
  assert.match(render(ui.PublicGuide, {}), /과제 예시 보기/)
  const html = render(ui.AppShell, { projects: [], name: '민', active: 'account', route: '#account' })
  assert.match(html, /문의 및 삭제 요청/)
  assert.doesNotMatch(html, /과제 예시 보기/)
})
