import assert from 'node:assert/strict'
import test from 'node:test'
import { build } from 'esbuild'
import { createRequire } from 'node:module'
import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'

async function load(entry) {
  const buildResult = await build({ entryPoints: [entry], bundle: true, write: false, packages: 'external',
    format: 'cjs', platform: 'node', jsx: 'automatic', loader: { '.css': 'empty' }, define: { 'import.meta.env': '{}' } })
  const mod = { exports: {} }
  new Function('module', 'exports', 'require', buildResult.outputFiles[0].text)(mod, mod.exports, createRequire(import.meta.url))
  return mod.exports
}

test('share text is an opt-in preview without private details, IDs, emails or links', async () => {
  const { progressText } = await load('src/projects/ProgressShare.tsx')
  const project = { id: 'secret-id', name: '시각디자인', tasks: [
    { title: '초안 https://private.test/x', status: '진행 중', due: '2026-12-13', detail: '어제 메모', assignee_ids: ['private-id'] },
    { title: '영상 test@example.net', status: '진행 중', due: '2026-12-14', review_status: 'requested' },
    { title: '완료본', status: '완료', due: '2026-12-14' },
  ] }
  const safe = progressText(project, new Date('2026-12-14T12:00:00+09:00'), false)
  assert.match(safe, /검토 중 1건/)
  assert.match(safe, /기한 지남 1건/)
  assert.doesNotMatch(safe, /시각디자인|초안|영상/)
  const titles = progressText(project, new Date('2026-12-14T12:00:00+09:00'), true)
  assert.match(titles, /초안/)
  assert.doesNotMatch(titles, /private|secret|example|http|메모|완료본/)
})

test('file directory keeps versions distinct and puts the current approved artifact first', async () => {
  const { fileGroups } = await load('src/projects/ProjectFiles.tsx')
  const row = { work_id: 'one', filename: '검토.pdf', latest: false, created_at: '2026-12-11T12:00:00Z' }
  const files = [{ ...row, attachment_id: 'a' }, { ...row, attachment_id: 'b', latest: true, approved: true },
    { ...row, work_id: 'two', attachment_id: 'c', latest: true }]
  assert.deepEqual(fileGroups(files, '검토').map(group => group.map(f => f.attachment_id)), [['b', 'a'], ['c']])
  assert.equal(fileGroups(files, '미등록').length, 0)
})

test('public signup gives contact and deletion instructions before any form step', async () => {
  const { PublicGuide } = await load('src/app/PublicGuide.tsx')
  const markup = renderToStaticMarkup(createElement(PublicGuide))
  assert.match(markup, /개인정보 처리 안내/)
  assert.match(markup, /삭제 요청/)
  assert.match(markup, /과제 예시 보기/)
  assert.doesNotMatch(markup, /@example|로그인 필요/)
})

test('share text assigns timed and all-day tasks to one deadline group', async () => {
  const { progressText } = await load('src/projects/ProgressShare.tsx')
  const due = '2026-12-15'
  const project = { name: '팀', tasks: [
    { title: '이미 마감', due, all_day: false, end_date: due + 'T10:00:00+09:00' },
    { title: '마감 예정', due, all_day: false, end_date: due + 'T13:00:00+09:00' },
    { title: '하루 마감', due, all_day: true, end_date: due + 'T00:00:00+09:00' },
  ] }
  const text = progressText(project, new Date(due + 'T12:00:00+09:00'), true)
  assert.match(text, /기한 지남 1건\n · 이미 마감\n오늘 마감 2건\n · 마감 예정\n · 하루 마감\n/)
})

test('document head describes the service and explains the no-script state', async () => {
  const { readFileSync } = await import('node:fs')
  const html = readFileSync(new URL('../index.html', import.meta.url), 'utf8')
  assert.match(html, /name="description"/)
  assert.match(html, /property="og:title" content="팀플링"/)
  assert.match(html, /<noscript>.*자바스크립트/)
  const auth = readFileSync(new URL('../src/app/AuthPage.tsx', import.meta.url), 'utf8')
  assert.match(auth, /숫자 6자리.*5분 동안 유효/)
  assert.match(auth, /8자 이상/)
  assert.match(auth, /이름 \(선택\)/)
  assert.match(auth, /2단계 중 2단계 · 인증 코드와 새 비밀번호 입력/)
  assert.match(auth, /document\.title/)
})
