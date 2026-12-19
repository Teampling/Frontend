import test from 'node:test'
import assert from 'node:assert/strict'
import { createRequire } from 'node:module'
import { build } from 'esbuild'
import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { newCondition } from '../src/submission/rules.ts'

const { outputFiles } = await build({
  entryPoints: ['src/submission/PlanEditor.tsx'], platform: 'node', bundle: true,
  write: false, format: 'cjs', jsx: 'automatic', external: ['react'],
})
const mod = { exports: {} }
new Function('module', 'exports', 'require', outputFiles[0].text)(mod, mod.exports, createRequire(import.meta.url))
const conditions = ['file', 'link', 'team', 'individual'].map(kind =>
  ({ ...newCondition(kind, kind), id: kind, work_id: null, event_id: null }))
const html = renderToStaticMarkup(createElement(mod.exports.PlanEditor, {
  plan: { source: '공지', deadline: '', destination: '', submitter_id: '', backup_id: null, conditions },
  status: { members: ['me'], candidates: [] }, name: id => id, focusCondition: 'file',
}))

test('offers the four check methods on every item without a wizard or source form', () => {
  const rows = html.split('<fieldset class="submission-condition">').slice(1)
  assert.equal(rows.length, 4)
  for (const label of ['파일 검사', '링크 접근 확인', '팀원 한 명 확인', '팀원 모두 확인']) {
    assert.match(rows[0], new RegExp(`<option[^>]*>${label}</option>`))
  }
  assert.match(rows[0], /<legend>항목 1<\/legend>/)
  assert.match(html, /<h2>완료 조건 설정<\/h2>/)
  assert.doesNotMatch(html, /<textarea|#submission-source|원문에서 조건 제안|다음:|이전|대조했어요/)
  assert.doesNotMatch(html, /<details/)
})

test('keeps result linking for file and link items and shows the file rule inline only for files', () => {
  assert.equal(html.match(/data-condition-result=/g)?.length, 2)
  assert.equal(html.match(/class="submission-file-rule"/g)?.length, 1)
  assert.match(html, /data-condition-filename="file"/)
  assert.match(html, /<label>예비 담당자 \(선택\)<select id="submission-backup"[^>]*><option value="" selected="">지정하지 않음/)
  assert.match(html, /<button type="submit">저장<\/button><button type="button" class="submission-secondary">취소<\/button>/)
  assert.doesNotMatch(html, /제출|submission-destination/)
  assert.doesNotMatch(html, /니다/)
})
