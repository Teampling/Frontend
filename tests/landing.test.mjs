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
  assert.match(html, /<h1 id="landing-title">흩어진 팀 일정과 파일,[\s\S]*한곳에서 끝까지<\/h1>/)
  assert.match(html, /할 일 배분부터 팀원 요청, 마감 전 완료 점검까지/)
  for (const title of ['할 일 · 담당자 정리', '팀원 요청 · 파일 모으기', '마감 전 완료 점검']) assert.match(html, new RegExp(title))
  const preview = html.split('<aside class="landing-preview"')[1].split('</aside>')[0]
  assert.match(preview, /도시경관 조사 · 팀 프로젝트/)
  assert.match(preview, /완료 점검 2\/3/)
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
