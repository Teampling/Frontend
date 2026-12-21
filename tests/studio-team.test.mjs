import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { createRequire } from 'node:module'
import test from 'node:test'
import { build } from 'esbuild'
import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'

const member = { id: 'lead', username: '리더', email: 'lead@example.org' }
const peer = { id: 'peer', username: '동료' }
const project = {
  id: 'team', leader_id: member.id, name: '연구팀', description: '', member_records: [member, peer],
  due: '2027-01-31', next_due: '2026-12-15T15:00:00Z', tasks: [], favorite: true,
}
const props = { project, projects: [project], reload: async () => {}, photo: '', headingRef: { current: null } }

// Render the actual pages without a browser or a live account.
async function pages(account = member) {
  const { outputFiles } = await build({
    stdin: { contents: ['ProjectMembers', 'ProjectSettings', 'InvitationPage', 'ProjectList']
      .map(name => `export * from './src/projects/${name}'`).join('\n'), resolveDir: process.cwd() },
    bundle: true, write: false, jsx: 'automatic', platform: 'node', format: 'cjs', packages: 'external',
    define: { 'import.meta.env': '{}' }, plugins: [{ name: 'test-account', setup(builder) {
      builder.onResolve({ filter: /app\/AuthProvider$/ }, () => ({ path: 'auth', namespace: 'fixture' }))
      builder.onLoad({ filter: /.*/, namespace: 'fixture' }, () => ({
        contents: `export const useAuth = () => ({ member: ${JSON.stringify(account)} })`,
      }))
    } }],
  })
  const module = { exports: {} }
  new Function('require', 'module', outputFiles[0].text)(createRequire(import.meta.url), module)
  return (page, hash, extra) => {
    globalThis.location = { hash }
    return renderToStaticMarkup(createElement(module.exports[page], { ...props, ...extra }))
  }
}

test('preview is fail-closed until authorized, even for a nonempty token', async () => {
  const render = await pages()
  const html = render('InvitationPage', '#invite/private', { token: 'private' })
  assert.doesNotMatch(html, /초대 수락|초대 거절|private|연구팀/)
  assert.match(html, /초대 확인 중/)
})

test('only the team lead can open invite controls; member links target assigned work and chat', async () => {
  const render = await pages()
  const html = render('ProjectMembers', '#project/team/members/invite')
  assert.match(html, /가입한 이메일/)
  assert.match(html, /초대 대기/)
  assert.match(html, /#project\/team\/work\/member-peer/)
  assert.match(html, /동료님과 대화/)
  assert.match(html, /<details.*팀원 제외/s)
  const asPeer = await pages(peer)
  const peerPage = asPeer('ProjectMembers', '#project/team/members/invite')
  assert.doesNotMatch(peerPage, /가입한 이메일|초대 대기|팀원 제외/)
  assert.match(peerPage, /팀원 초대는 팀장.*만 보낼 수 있어요/)
  assert.match(peerPage, /프로젝트 나가기/)
  assert.equal(asPeer('ProjectSettings', '#project/team/settings'), '')
})

test('new project opens the named form and six accessible artwork options; list prioritizes pins', async () => {
  const render = await pages()
  const html = render('ProjectList', '#projects/new')
  assert.match(html, /name="name"/)
  for (const style of ['loop', 'wave', 'bloom', 'orbit', 'fold', 'grid']) assert.ok(html.includes(`value="${style}"`))
  const list = render('ProjectList', '#projects', { projects: [{ ...project, favorite: false, id: 'other', name: '다른 팀' }, project] })
  assert.ok(list.indexOf('연구팀') < list.indexOf('다른 팀'))
  assert.match(list, /팀장/)
  assert.match(list, /할 일 마감 12월 16일 \(수\)/)
  assert.match(list, /aria-pressed="true"/)
})

test('member removal evicts the row immediately and request fields show their required mark', () => {
  const members = readFileSync(new URL('../src/projects/ProjectMembers.tsx', import.meta.url), 'utf8')
  const app = readFileSync(new URL('../src/app/App.tsx', import.meta.url), 'utf8')
  const composer = readFileSync(new URL('../src/coordination/WorkCoordination.tsx', import.meta.url), 'utf8')
  assert.match(members, /refreshAfterMemberRemoval\(project\.id, item\.id, \(\) => removeMember\(project\.id, item\.id\)\)/)
  assert.ok(app.indexOf('evictMembers(projectId') !== -1 && app.indexOf('evictMembers(projectId') < app.indexOf('await remove()'))
  assert.match(composer, /<span>\{label\} <span className="tp-coord-required" aria-hidden="true">\*<\/span><\/span>/)
  for (const label of ['progress', 'working_material', 'next_availability', 'remaining']) {
    assert.match(composer, new RegExp(`field\\('${label}'`))
  }
})

test('deletion requires review, is unavailable with another team member, and does not promise recovery', async () => {
  const render = await pages()
  const html = render('ProjectSettings', '#project/team/settings')
  assert.match(html, /팀장만 남아/)
  assert.match(html, /이 화면에서 되돌릴 수 없어요/)
  assert.match(html, /<button[^>]*disabled=""[^>]*>삭제 전 확인/)
  assert.doesNotMatch(html, /삭제 확정/)
  assert.match(html, /#project\/team\/members\/invite/)
  assert.match(html, /name="banner"/)
  const solo = render('ProjectSettings', '#project/team/settings', { project: { ...project, member_records: [member] } })
  assert.doesNotMatch(solo, /<button[^>]*disabled=""[^>]*>삭제 전 확인/)
})
