import assert from 'node:assert/strict'
import { createRequire } from 'node:module'
import test from 'node:test'
import { build } from 'esbuild'
import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'

const projects = [
  { id: 'other', name: 'Studio Other' },
  { id: 'older', name: 'Studio Older' },
  { id: 'pinned', name: 'Research', favorite: true },
  { id: 'newest', name: 'Studio Newest' },
  { id: 'pinned-recent', name: 'Studio Favorite', favorite: true },
]
const recent = ['removed', 'newest', 'pinned-recent', 'older']
const { outputFiles } = await build({
  entryPoints: ['src/app/AppShell.tsx'],
  bundle: true, write: false, jsx: 'automatic', platform: 'node', format: 'cjs', packages: 'external',
  define: { 'import.meta.env': '{}' }, loader: { '.css': 'empty' },
  plugins: [{ name: 'session-fixture', setup(builder) {
    builder.onResolve({ filter: /AuthProvider$/ }, () => ({ path: 'session', namespace: 'fixture' }))
    builder.onLoad({ filter: /.*/, namespace: 'fixture' }, () => ({
      contents: 'export const useAuth = () => ({ member: { id: "picker-member" } })',
    }))
  } }],
})
const module = { exports: {} }
new Function('require', 'module', outputFiles[0].text)(createRequire(import.meta.url), module)
const { AppShell, groupProjectMatches } = module.exports

test('picker lists each team once and uses the signed-in member’s recent order', () => {
  const previous = globalThis.localStorage
  globalThis.localStorage = {
    getItem: key => key === 'teampling-recent-picker-member' ? JSON.stringify(recent) : null,
  }
  try {
    const html = renderToStaticMarkup(createElement(AppShell, { projects, route: 'home', name: 'Member' }))
    const dialog = html.match(/<dialog\b.*?<\/dialog>/s)[0]
    assert.match(dialog, /고정 프로젝트.*최근 프로젝트.*다른 프로젝트/s)
    assert.deepEqual([...dialog.matchAll(/href="#project\/([^/]+)\/overview"/g)].map(match => match[1]),
      ['pinned-recent', 'pinned', 'newest', 'older', 'other'])
    assert.match(html, /내 정보/)
    assert.doesNotMatch(html, /프로필/)
  } finally {
    globalThis.localStorage = previous
  }
})

test('the account link shows the member photo or the same person icon as mobile navigation', () => {
  function account(photo) {
    const html = renderToStaticMarkup(createElement(AppShell, { projects, route: '#account', active: 'account', name: '지우', photo }))
    return [...html.matchAll(/<a [^>]*href="#account".*?<\/a>/gs)].map(match => match[0])
  }
  const [profile, mobile] = account('')
  assert.match(profile, /aria-label="지우님 내 정보" aria-current="page"/)
  assert.match(profile, /<svg [^>]*aria-hidden="true"/)
  assert.equal(profile.match(/<path d="([^"]+)"/)[1], mobile.match(/<path d="([^"]+)"/)[1])
  const [withPhoto] = account('/member.png')
  assert.match(withPhoto, /<img [^>]*src="\/member.png"[^>]*alt=""/)
  assert.doesNotMatch(withPhoto, /<svg/)
})

test('search filters within ranked groups and omits empty groups', () => {
  assert.deepEqual(groupProjectMatches(projects, recent, '  STUDIO  ').map(group => group.projects.map(project => project.id)),
    [['pinned-recent'], ['newest', 'older'], ['other']])
  assert.deepEqual(groupProjectMatches(projects, recent, 'missing'), [])
  assert.deepEqual(groupProjectMatches(projects, null, 'newest').map(group => group.projects.map(project => project.id)),
    [['newest']])
  const described = [{ id: 'a', name: 'Alpha', description: '포스터 제작' }, { id: 'b', name: 'Beta', description: '영상 편집' }]
  assert.deepEqual(groupProjectMatches(described, [], '포스터').flatMap(group => group.projects.map(project => project.id)), ['a'])
})
