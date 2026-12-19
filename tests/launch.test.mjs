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

test('file directory keeps versions distinct and puts the current approved artifact first', async () => {
  const { fileGroups } = await load('src/projects/ProjectFiles.tsx')
  const row = { work_id: 'one', filename: '검토.pdf', latest: false, created_at: '2026-12-11T12:00:00Z' }
  const files = [{ ...row, attachment_id: 'a' }, { ...row, attachment_id: 'b', latest: true, approved: true },
    { ...row, work_id: 'two', attachment_id: 'c', latest: true }]
  assert.deepEqual(fileGroups(files, '검토').map(group => group.map(f => f.attachment_id)), [['b', 'a'], ['c']])
  assert.equal(fileGroups(files, '미등록').length, 0)
})

test('public footer gives contact and deletion instructions in the shared dialog', async () => {
  const { WorkspaceFooter } = await load('src/app/WorkspaceFooter.tsx')
  const markup = renderToStaticMarkup(createElement(WorkspaceFooter, { onTop: () => {} }))
  assert.match(markup, /개인정보 처리 안내/)
  assert.match(markup, /문의 및 삭제 요청/)
  assert.match(markup, /<dialog[^>]*class="privacy-dialog"/)
  assert.doesNotMatch(markup, /<details/)
  assert.doesNotMatch(markup, /@example|로그인 필요/)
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