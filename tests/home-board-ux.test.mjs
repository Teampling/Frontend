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
test('review is the primary status on board, list and calendar; approval precedes completion', () => {
  for (const view of ['board', 'list', 'cal']) {
    const html = collection({ view, entries: [entry(5, { review_status: 'requested', reviewer_id: 'me' })] })
    const row = html.match(/<article[^>]*>.*?<\/article>/s)?.[0] ?? ''
    assert.match(row, /확인 기다리는 중/)
    assert.match(row, /승인 후에만 완료/)
    assert.match(row, /href="#project\/p\/work\/t5"/)
    assert.match(row, /확인하러 가기/)
    assert.doesNotMatch(row, /검토 대기|완료로 이동/)
    if (view !== 'board') assert.doesNotMatch(row, /진행 중|<select/)
    else assert.match(row, /진행 단계를 바꿔도 확인 요청은 유지/)
    const changes = collection({ view, entries: [entry(9, { review_status: 'changes' })] })
    assert.match(changes, /다시 확인을 요청/)
    assert.doesNotMatch(changes, /완료로 이동/)
  }
})

test('new task puts the start and timezone in one disclosure and keeps due date visible', () => {
  const html = render(ui.TaskEditor, { project })
  assert.equal((html.match(/서울 기준/g) ?? []).length, 1)
  assert.match(html, /<details[^>]*><summary>시작일.*?name="start".*?<\/details>/s)
  assert.ok(html.indexOf('name="due"') < html.indexOf('name="start"'))
  assert.equal((html.match(/디자인/g) ?? []).length, 0)
})
