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

test('explains each check with an example at the point of selection', () => {
  const rows = html.split('<fieldset class="submission-condition">').slice(1)
  assert.equal(rows.length, 4)
  for (const [index, pattern] of [/검토 승인.*파일 형식/, /올린 사람 외의 팀원/, /팀원 한 명/, /팀원 모두/].entries()) {
    const row = rows[index].split('</fieldset>')[0]
    assert.match(row, pattern)
    assert.match(row, /예:/)
  }
})

test('result selection and backup owner stay visible while only the file spec stays collapsed', () => {
  assert.equal(html.match(/data-condition-result=/g)?.length, 2)
  assert.equal(html.replace(/<details.*?<\/details>/gs, '').match(/data-condition-result=/g)?.length, 2)
  assert.match(html, /<label>예비 담당자 \(선택\)<select[^>]*><option value="" selected="">지정하지 않음/)
  assert.match(html, /<details class="submission-extra"><summary>파일 규격/)
  assert.equal((html.match(/<details/g) ?? []).length, 1)
})
