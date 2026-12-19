import assert from 'node:assert/strict'
import test from 'node:test'
import { createRequire } from 'node:module'
import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { build } from 'esbuild'

const { outputFiles } = await build({
  stdin: { contents: `export { AuthPage } from './src/app/AuthPage'`, resolveDir: process.cwd() },
  bundle: true, write: false, platform: 'node', format: 'cjs', jsx: 'automatic', external: ['react', 'react-dom'],
  loader: { '.css': 'empty' }, define: { 'import.meta.env': '{}' },
  plugins: [{ name: 'stub-auth', setup(builder) {
    builder.onResolve({ filter: /AuthProvider$/ }, () => ({ path: 'auth', namespace: 'fixture' }))
    builder.onLoad({ filter: /.*/, namespace: 'fixture' }, () => ({
      contents: `export const useAuth = () => ({ member: null, accessToken: null, loading: false, error: '', login: async () => {}, logout: async () => {}, refresh: async () => {} })`,
    }))
  } }],
})
const mod = { exports: {} }
new Function('module', 'exports', 'require', outputFiles[0].text)(mod, mod.exports, createRequire(import.meta.url))

test('logged-out home shows the introduction only, with sign-in buttons in the header', () => {
  globalThis.location = { pathname: '/', hash: '' }
  const html = renderToStaticMarkup(createElement(mod.exports.AuthPage))
  const main = html.split('<main class="landing-main">')[1].split('</main>')[0]
  assert.match(main, /함께 만드는[\s\S]*팀 프로젝트 공간/)
  assert.match(main, /예시 프로젝트[\s\S]*동네 산책 지도 만들기/)
  for (const label of ['할 일', '팀원 요청과 자료', '달력과 완료 점검']) assert.match(main, new RegExp(`>${label}\\s*</button>`))
  assert.match(main, /담당자[\s\S]*마감일/)
  assert.deepEqual([...main.matchAll(/class="sample-state [^"]+">([^<]+)</g)].map(m => m[1]).sort(), ['할 일', '진행 중', '완료'].sort())
  assert.doesNotMatch(main, /검토 요청/)
  const header = html.split('<header class="landing-header">')[1].split('</header>')[0]
  assert.match(header, /<a class="landing-brand"[\s\S]*팀플링/)
  assert.match(header, /로그인[\s\S]*회원가입/)
  assert.doesNotMatch(html, /<form|name="email"|name="password"|landing-auth/)
  assert.match(html, /<footer class="workspace-footer">[\s\S]*개인정보 처리 안내[\s\S]*문의하기[\s\S]*맨 위로/)
  assert.match(html, /<dialog[^>]*class="privacy-dialog"/)
  assert.doesNotMatch(html, /<details/)
  assert.match(html, /© 2026 Teampling/)
  assert.equal((html.match(/<h1/g) ?? []).length, 1)
})
