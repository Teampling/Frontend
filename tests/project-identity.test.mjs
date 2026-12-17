import test from 'node:test'
import assert from 'node:assert/strict'
import { build } from 'esbuild'
import { createRequire } from 'node:module'

const require = createRequire(import.meta.url)
const { outputFiles } = await build({
  stdin: { loader: 'tsx', resolveDir: process.cwd(), contents: `
    import { renderToStaticMarkup } from 'react-dom/server'
    import { RoomLink } from './src/chat/RoomLists'
    import { BannerPicker } from './src/projects/BannerPicker'
    export const room = (project, room) => renderToStaticMarkup(<RoomLink project={project} room={room} directory />)
    export const picker = () => renderToStaticMarkup(<BannerPicker />)
  ` }, bundle: true, platform: 'node', loader: { '.css': 'empty' }, format: 'cjs', jsx: 'automatic', write: false,
  define: { 'import.meta.env': '{}' }, plugins: [{ name: 'auth', setup(b) {
    b.onResolve({ filter: /AuthProvider$/ }, () => ({ path: 'auth', namespace: 'fixture' }))
    b.onLoad({ filter: /.*/, namespace: 'fixture' }, () => ({ contents: `export const useAuth = () => ({ member: {id: 'me'} })` }))
  } }],
})
const fixture = { exports: {} }
new Function('require','module','exports', outputFiles[0].text)(require, fixture, fixture.exports)
const { room, picker } = fixture.exports
const p = { id: 'p', name: '독서회', banner: 'fold' }
test('project name and distinctive artwork identify a group even without an uploaded image', () => {
  const html = room(p, { id: 'g', type: 'group', members: [] })
  assert.match(html, /<strong>독서회 단체 채팅<\/strong>/)
  assert.match(html, /data-banner="fold"/)
  assert.match(html, />독</)
  assert.doesNotMatch(html, /<small class="project-meta">독서회/)
})
test('loop room colors distinguish projects with identical initials and survive renaming', () => {
  const color = (id, name = '독서회') => {
    const html = room({ id, banner: 'loop', name }, { id: 'g', type: 'group', members: [] })
    return html.match(/background-color:([^";]+)/)?.[1]
  }
  assert.ok(color('p1'))
  assert.notEqual(color('p1'), color('p2'))
  assert.equal(color('p1'), color('p1', '새 이름'))
})
test('private conversation retains peer identity and project context', () => {
  const html = room(p, { id: 'd', type: 'direct', members: [{id:'me'}, {id:'friend',username:'수현'}] })
  assert.match(html, /<strong>수현<\/strong>/)
  assert.match(html, /<small class="project-meta">독서회/)
})
test('project creation offers an image and keeps all existing fallback banners', () => {
  const html = picker()
  assert.match(html, /type="file"/)
  assert.equal((html.match(/type="radio"/g) ?? []).length, 6)
})
