import test from 'node:test'
import assert from 'node:assert/strict'
import { build } from 'esbuild'
import { createRequire } from 'node:module'

// Render the real UI without network or a new test dependency.
const require = createRequire(import.meta.url)
const { outputFiles } = await build({
  stdin: { loader: 'tsx', resolveDir: new URL('../', import.meta.url).pathname, contents: `
    import { renderToStaticMarkup } from 'react-dom/server'
    import { Requests } from './src/coordination/WorkCoordination'
    import { Portfolio } from './src/coordination/Portfolio'
    import { TaskDependencies } from './src/tasks/TaskDetail'
    import * as inbox from './src/coordination/PersonalInbox'
    const work = (id, title, state, assignee_ids = []) => ({ id, title, state, assignee_ids,
      blocked: id === 'w', overdue: false, can_edit_dependencies: true, end_date: '2026-12-16' })
    const item = (id, status, kind = 'help') => ({ id, status, kind, work_id: 'w', sender_id: 'author',
      recipient_id: 'me', remaining: '<b>private note</b>', progress: '중간 초안', working_material: 'javascript:example',
      next_availability: '오후', created_at: '2026-12-25T10:00:00Z' })
    const data = {
      works: [work('w', '도록 편집', 'doing', ['author']), work('x', '캡션 정리', 'doing', ['me'])],
      people: [{ id: 'me', name: '받은 사람' }, { id: 'author', name: '지우' }],
      dependencies: [{ work_id: 'w', upstream_id: 'x' }],
      requests: [item('accepted', 'accepted'), item('waiting', 'pending', 'transfer')],
      offline: [{ id: 'off1', owner_id: 'author', reviewer_id: 'me', title: '회의 진행', summary: '회의를 이끌었어요',
        status: 'pending', correction: '', version: 1 }],
      evidence: [{ id: 'work:x', title: '작성만', summary: '작업 작성' },
        { id: 'result:x', title: '표지 결과', summary: '결과물 등록' }, { id: 'review:x', title: '팀 확인', summary: '검토 승인' }],
    }
    const props = { data, workId: 'w', projectId: 'p', memberId: 'me', save: async () => true, saving: false }
    const inboxRows = [{ id: 'waiting', kind: 'transfer', status: 'pending', project_id: 'p', project_name: '전시',
      work_id: 'w', work_title: '도록 편집', sender_name: '지우', assignee_names: ['지우'] },
      { id: 'accepted', kind: 'help', status: 'accepted', project_id: 'p', project_name: '전시',
      work_id: 'w', work_title: '도록 편집', sender_name: '지우', assignee_names: ['지우'] }]
    export const requests = renderToStaticMarkup(<Requests {...props} />)
    export const otherTask = renderToStaticMarkup(<Requests {...props} workId="x" />)
    export const bystander = renderToStaticMarkup(<Requests {...props} memberId="other" />)
    export const direct = renderToStaticMarkup(<Requests {...props} compose />)
    export const dependencies = renderToStaticMarkup(<TaskDependencies data={data} project={{ id: 'p' }} taskId="w" />)
    export const portfolio = renderToStaticMarkup(<Portfolio {...props} projectName="전시" />)
    export const personal = renderToStaticMarkup(<inbox.InboxSections rows={inboxRows} showPending />)
    const chain = { ...data, works: [...data.works, work('done', '완료한 중간 작업', 'done')],
      dependencies: [{ work_id: 'w', upstream_id: 'done' }, { work_id: 'done', upstream_id: 'x' }] }
    export const blocked = renderToStaticMarkup(<TaskDependencies data={chain} project={{ id: 'p' }} taskId="w" />)
    export const cleared = renderToStaticMarkup(<TaskDependencies data={{ ...chain,
      works: chain.works.map(w => w.id === 'x' ? { ...w, state: 'done' } : w) }} project={{ id: 'p' }} taskId="w" />)
  ` },
  bundle: true, write: false, platform: 'node', format: 'cjs', jsx: 'automatic', loader: { '.css': 'empty' },
  define: { 'import.meta.env': '{}' },
})
const mod = { exports: {} }
new Function('module', 'exports', 'require', outputFiles[0].text)(mod, mod.exports, require)
const { requests, otherTask, bystander, direct, dependencies, portfolio, personal, blocked, cleared } = mod.exports

test('received decisions render before the closed composer and keep notes as plain text', () => {
  assert.match(requests, /나에게 온 요청 1개/)
  assert.match(requests, /팀원 요청/)
  assert.match(requests, /담당 변경 요청/)
  assert.doesNotMatch(requests, /인계 제안/)
  assert.ok(requests.indexOf('수락</button>') < requests.indexOf('새 요청'))
  assert.match(requests, /보낸 사람 지우/)
  assert.doesNotMatch(requests, /<form|href="javascript:/)
  assert.match(requests, /&lt;b&gt;private note&lt;\/b&gt;/)
  assert.match(requests, /담당자는 지우님 그대로예요/)
  // The request content and its consequence come before the decision buttons.
  assert.ok(requests.indexOf('중간 초안') < requests.indexOf('수락</button>'))
  assert.match(requests, /수락하면 담당자가 나로 바뀌어요/)
  assert.match(requests, /12월 25일 \(금\) 19:00에 보냈어요/)
})

test('the task help route opens a preselected form without choosing a different recipient', () => {
  assert.doesNotMatch(direct, /할 일 선택|캡션 정리/)
  assert.match(direct, /받는 팀원/)
  assert.doesNotMatch(direct, /name="remaining"/)
})

test('personal inbox keeps pending requests separate from accepted help and uses original task links', () => {
  assert.match(personal, /받은 요청함[\s\S]*#project\/p\/work\/w\/waiting/)
  assert.match(personal, /담당 변경 요청/)
  assert.match(personal, /도와주기로 한 일[\s\S]*#project\/p\/work\/w/)
  assert.match(personal, /담당자는 지우님 그대로예요/)
  assert.doesNotMatch(personal, /#project\/p\/work\/w\/accepted/)
})

test('dependency links identify the prerequisite owner without the old two-work picker', () => {
  assert.match(dependencies, /도록 편집 전에 끝낼 일/)
  assert.match(dependencies, /#project\/p\/work\/x[^>]*>캡션 정리<\/a>[\s\S]*담당 받은 사람/)
  assert.doesNotMatch(dependencies, /그다음 할 일 선택/)
})

test('portfolio starts with exportable records and leaves the author-only entry out of print selections', () => {
  assert.match(portfolio, /내가 한 일/)
  assert.ok(portfolio.indexOf('내보낼 기록 선택') < portfolio.indexOf('앱 밖에서 한 일 추가'))
  assert.match(portfolio, /결과물[\s\S]*표지 결과[\s\S]*검토[\s\S]*팀 확인/)
  assert.match(portfolio, /작성·담당 기록[\s\S]*작성만/)
  assert.doesNotMatch(portfolio, /<form|<input[^>]+>\s*<span><strong>작성만/)
  assert.match(portfolio, /앱 밖에서 한 일[\s\S]*회의 진행[\s\S]*이 내용이 맞아요/)
  assert.doesNotMatch(portfolio, /오프라인 기여/)
})

test('the detail shows an unfinished prerequisite through a completed intermediate and clears when it finishes', () => {
  assert.match(blocked, /도록 편집 전에 끝낼 일:[\s\S]*#project\/p\/work\/x[^>]*>캡션 정리<\/a>[\s\S]*담당 받은 사람/)
  assert.doesNotMatch(cleared, /전에 끝낼 일:|담당 받은 사람/)
})

test('a request never renders notes or actions for a bystander', () => {
  assert.doesNotMatch(bystander, /private note|요청 취소|수락<\/button>/)
})
test('a task shows only requests tied to its own work ID', () => {
  assert.doesNotMatch(otherTask, /private note|중간 초안|보낸 사람 지우/)
})
