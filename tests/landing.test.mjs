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
  assert.match(main, /복잡한 설정 없이 팀을 열고 첫 할 일을 올려 보세요\. 아래에서 바로 체험할 수 있어요\./)
  assert.doesNotMatch(main, /<img|<svg|<table|href="#project/)
  assert.doesNotMatch(main.replace(/<[^>]+>/g, ''), /검토 요청/)
  assert.match(main, /검토 대기/)
  assert.match(main, /data-lane="검토 요청"[\s\S]*?전시 포스터 디자인/)
  assert.match(main, /프로젝트 미리보기[\s\S]*동네 기록 전시회/)
  for (const label of ['할 일', '달력', '자료', '완료 점검', '목록', '보드', '필터', '팀원 요청']) assert.ok(main.includes(`>${label}</button>`))
  assert.match(main, /role="table" aria-label="할 일 목록"/)
  assert.match(main, /class="st-assignees"[\s\S]*avatar chat-avatar/)
  const states = [...main.matchAll(/class="preview-state"[^>]*>([^<]+)</g)].map(m => m[1])
  assert.deepEqual([...new Set(states)].sort(), ['할 일', '진행 중', '완료'].sort())
  const header = html.split('<header class="landing-header">')[1].split('</header>')[0]
  assert.match(header, /<a class="landing-brand"[\s\S]*팀플링/)
  assert.match(header, /로그인[\s\S]*회원가입/)
  assert.doesNotMatch(html, /<form|name="email"|name="password"|landing-auth-main/)
  assert.match(html, /<footer class="workspace-footer">[\s\S]*개인정보 처리 안내[\s\S]*문의하기[\s\S]*맨 위로/)
  assert.match(html, /<dialog[^>]*class="privacy-dialog"/)
  assert.doesNotMatch(html, /<details/)
  assert.match(html, /© 2026 Teampling/)
  assert.equal((html.match(/<h1/g) ?? []).length, 1)
})

test('landing shows hero actions, a three-part zigzag showcase with real UI slices, and a closing signup band', () => {
  globalThis.location = { pathname: '/', hash: '' }
  const html = renderToStaticMarkup(createElement(mod.exports.AuthPage))
  const main = html.split('<main class="landing-main">')[1].split('</main>')[0]
  const intro = main.split('<section id="landing-preview"')[0]
  assert.match(intro, /누가 뭘 맡았는지,<span>더 묻지 않아도 되도록\.<\/span>/)
  assert.match(intro, /복잡한 설정 없이 팀을 열고 첫 할 일을 올려 보세요\. 아래에서 바로 체험할 수 있어요\./)
  assert.match(intro, /<button type="button" class="landing-cta is-primary">지금 시작하기<\/button>/)
  assert.match(intro, /<button type="button" class="landing-cta is-secondary">예시 둘러보기<\/button>/)
  assert.match(main, /<section id="landing-preview" class="landing-workspace" aria-label="프로젝트 미리보기">/)
  const features = main.split('<div class="landing-features">')[1].split('<section class="landing-closing"')[0]
  const rows = features.split('<section class="feature-row').slice(1)
  assert.equal(rows.length, 3)
  assert.ok(rows[0].startsWith('" aria-labelledby="feature-tasks-title">'))
  assert.ok(rows[1].startsWith(' is-reversed" aria-labelledby="feature-requests-title">'))
  assert.ok(rows[2].startsWith('" aria-labelledby="feature-checks-title">'))
  const headings = rows.map(row => row.match(/<h2[^>]*>([\s\S]*?)<\/h2>/)[1].replace(/<[^>]+>/g, ''))
  assert.deepEqual(headings, ['01 · 할 일과 마감일', '02 · 팀원 요청과 첨부 자료', '03 · 마감 전 완료 점검'])
  // 01: three status badges, assignee avatars and a deadline week strip
  for (const state of ['할 일', '진행 중', '완료']) assert.ok(rows[0].includes(`data-status="${state}">${state}</span>`))
  assert.match(rows[0], /class="feature-assignee"[\s\S]*avatar chat-avatar/)
  assert.match(rows[0], /class="feature-week"[\s\S]*data-today="true"[\s\S]*data-due="true"/)
  assert.match(rows[0], /<time[^>]*data-deadline="today"/)
  assert.doesNotMatch(main, /무료로|v2 최종|이번 주 마감|12월 18일|제출 직전/)
  assert.match(rows[1], /도움[\s\S]*담당자[\s\S]*담당 변경[\s\S]*수락/)
  assert.match(rows[2], /팀장[\s\S]*최종 완료/)
  const copy = main.replace(/<[^>]+>/g, '').replace(/&#x27;/g, "'")
  assert.ok(copy.includes('오늘 마감인 일, 단톡방 뒤지지 않아도 바로 보입니다.'))
  assert.ok(copy.includes("목록과 달력에서 담당자와 남은 마감을 확인하고, 검토가 필요한 일은 보드의 '검토 대기'에 따로 모아 둡니다."))
  assert.ok(copy.includes('잠깐 봐달라는 요청과 넘겨줄 일을 섞지 않습니다.'))
  assert.ok(copy.includes("도움이 필요하면 '도움 요청', 담당자를 바꿀 땐 '담당 변경 요청'으로 나눕니다. 첨부 파일도 업로드 버전과 검토 상태가 남아 최종본을 헷갈리지 않습니다."))
  assert.ok(copy.includes('파일만 올라왔다고 끝난 게 아니니까.'))
  assert.ok(copy.includes('팀장이 정한 완료 조건에 맞춰 빠진 파일과 남은 승인을 한눈에 체크합니다. 조건을 모두 채우면 담당자가 최종 완료를 기록합니다.'))
  // 02: request kinds and file version badges
  assert.match(rows[1], /feature-request[\s\S]*도움 요청[\s\S]*담당 변경 요청/)
  assert.match(rows[1], /포스터_v2\.pdf[\s\S]*2번째 업로드[\s\S]*포스터_v1\.pdf[\s\S]*>1번째 업로드</)
  // 03: completion check progress and checklist
  assert.match(rows[2], /완료 점검 <span>1\/3<\/span>/)
  assert.match(rows[2], /role="progressbar" aria-label="완료 점검 3개 중 1개 확인" aria-valuemin="0" aria-valuemax="3" aria-valuenow="1"/)
  assert.match(rows[2], /인쇄용 PDF가 빠졌어요\.[\s\S]*파일 필요/)
  assert.equal((rows[2].match(/data-done="true"/g) ?? []).length, 1)
  const closing = main.split('<section class="landing-closing"')[1]
  assert.match(closing, /<h2 id="landing-closing-title">지금 팀 공간을 만들고, 첫 할 일을 올려 보세요\.<\/h2>/)
  assert.match(closing, /<button type="button" class="landing-cta is-primary">회원가입하고 시작하기<\/button>/)
  assert.ok(main.indexOf('landing-closing') > main.indexOf('landing-features'))
})
