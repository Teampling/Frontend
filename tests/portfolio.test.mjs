import assert from 'node:assert/strict'
import test from 'node:test'
import { build } from 'esbuild'
import { createRequire } from 'node:module'
import { contributionStory, portfolioText, selectedEvidence } from '../src/coordination/evidence.ts'

// caseStudy.ts imports the shared masking helper without a file extension, so bundle it the
// same way the app does before exercising the exported helpers.
const require = createRequire(import.meta.url)
const { outputFiles } = await build({
  stdin: { loader: 'ts', resolveDir: new URL('../', import.meta.url).pathname,
    contents: "export * from './src/coordination/caseStudy'" },
  bundle: true, write: false, platform: 'node', format: 'cjs',
})
const mod = { exports: {} }
new Function('module', 'exports', 'require', outputFiles[0].text)(mod, mod.exports, require)
const {
  caseStudyMetrics, formatIssueDate, offlineFromRow, padCount, peerReviewRows,
  portfolioChecklist, portfolioParagraphs, recordKind, recordStatus, workStateLabel,
} = mod.exports

test('portfolio keeps link labels and surrounding prose, never nested destination tails', () => {
  assert.equal(portfolioText('[문서](https://team.test/design(v2)?token=PRIVATE)'), '문서')
  assert.equal(portfolioText('참고 [설계](/archive(v1(a))/draft?token=PRIVATE)와 [원본](https://team.test/x\\)?secret=PRIVATE) 확인'), '참고 설계와 원본 확인')
  assert.equal(portfolioText('[결과 [보기](https://team.test/(a)?token=PRIVATE)](../folder(v1)/PRIVATE) 완료'), '결과 보기 완료')
  assert.equal(portfolioText('[자료](<https://team.test/a)?token=PRIVATE> "설명") 공유'), '자료 공유')
  assert.equal(portfolioText('[me@example.test](https://team.test/(v2)?token=PRIVATE) 검토'), '검토')
  assert.equal(portfolioText('[검토 \\[완료\\]](docs(v2)?token=PRIVATE "title) PRIVATE")'), '검토 [완료]')
  assert.equal(portfolioText('[결과\\]물](docs(v2)?token=PRIVATE)'), '결과]물')
})

test('brackets in code labels cannot expose relative destinations', () => {
  assert.equal(portfolioText('[문서 `]`](docs(v2)?token=PRIVATE)'), '문서 `]`')
  assert.equal(portfolioText('참고 [결과 [보기 ``]`[``](draft?token=PRIVATE)](docs(v2)/PRIVATE) 확인'), '참고 결과 보기 ``]`[`` 확인')
  assert.equal(portfolioText('Node.js ](docs(v2)?token=PRIVATE "설명) PRIVATE") Next.js'), 'Node.js Next.js')
})

test('plain technology names survive Korean particles but are not a hostname exemption', () => {
  const sentence = 'Node.js와 Next.js를 사용해 웹을 개발했습니다.'
  assert.equal(portfolioText(sentence), sentence)
  assert.equal(portfolioText('Node.js, Next.js. Vue.js 기반'), 'Node.js, Next.js. Vue.js 기반')
  assert.equal(portfolioText('참조 Node.js/private Next.js?token=PRIVATE Vue.js#private Node.js:3000/path'), '참조')
  assert.equal(portfolioText('참조 Node.js./private Next.js.:3000/path'), '참조')
  assert.equal(portfolioText('링크 https://Node.js //Next.js sub.node.js next.js.test user@node.js team.js private.internal'), '링크')
  assert.equal(portfolioText('[Node.js](https://node.js/a(v2)?token=PRIVATE) 사용'), 'Node.js 사용')
})

test('selected work becomes first-person actions, not an inferred delivery or approval received', () => {
  const rows = [
    { id: 'event:1', title: '표지 https://private.test', summary: '결과물 등록' },
    { id: 'event:2', title: '표지 https://private.test', summary: '결과물 등록' },
    { id: 'event:3', title: '목차', summary: '검토 승인' },
    { id: 'event:4', title: '인쇄', summary: '검토 요청' },
    { id: 'event:5', title: '제외', summary: '작업 파일 첨부' },
  ]
  const selected = selectedEvidence(rows, new Set(rows.slice(0, 4).map(row => row.id)))
  assert.equal(contributionStory(selected), '「표지」 작업에 결과물을 등록했습니다. 「목차」 작업을 검토하고 승인했습니다. 「인쇄」 작업의 검토를 요청했습니다.')
})

test('an offline entry remains self-reported, and an assignment is not an action', () => {
  const rows = [
    { id: 'work:1', title: '다른 기록', summary: '작업 담당' },
    { id: 'offline:2:3', title: '현장 조사', summary: '팀원 확인 대기 · 현장 답사' },
  ]
  assert.equal(contributionStory(rows), '「현장 조사」 활동을 직접 기록했습니다.')
})

const people = [{ id: 'me', name: '민지' }, { id: 'peer', name: '지우' }, { id: 'third', name: '수아' }]
const work = (id, title, state, assignee_ids) => ({ id, title, state, assignee_ids,
  end_date: '2026-05-01', can_edit_dependencies: false, blocked: false, overdue: false })
const works = [
  work('w1', '표지 디자인', 'done', ['me']),
  work('w2', '도록 편집', 'doing', ['me', 'peer']),
  work('w3', '인쇄 감리', 'planned', ['peer']),
]
const evidence = [
  { id: 'work:w2', title: '도록 편집', summary: '작업 작성 · 작업 담당' },
  { id: 'event:1', title: '표지 디자인', summary: '결과물 등록' },
  { id: 'event:2', title: '도록 편집', summary: '작업 파일 첨부' },
  { id: 'event:3', title: '목차', summary: '검토 요청' },
  { id: 'event:4', title: '교정본', summary: '검토 승인' },
  { id: 'event:5', title: '교정본', summary: '수정 요청' },
]
const offline = [
  { id: 'o1', owner_id: 'me', reviewer_id: 'peer', title: '현장 조사', summary: '인쇄소 방문 https://private.test', status: 'confirmed', correction: '', version: 2 },
  { id: 'o2', owner_id: 'me', reviewer_id: 'third', title: '회의 진행', summary: '주간 회의', status: 'pending', correction: '', version: 1 },
  { id: 'o3', owner_id: 'me', reviewer_id: 'peer', title: '초안 검토', summary: '동료 초안 검토', status: 'correction', correction: '일자 확인', version: 1 },
  { id: 'o4', owner_id: 'peer', reviewer_id: 'me', title: '면담 기록', summary: '인터뷰 정리', status: 'confirmed', correction: '', version: 1 },
  { id: 'o5', owner_id: 'third', reviewer_id: 'other', title: '타인 기록', summary: '비공개', status: 'pending', correction: '', version: 1 },
]
const requests = [{ id: 'r1', work_id: 'w2', sender_id: 'peer', recipient_id: 'me', kind: 'help', status: 'pending',
  progress: '', working_material: '', remaining: '', next_availability: '' }]

test('case study KPIs count real assigned work, deliverables, peer reviews and offline confirmations', () => {
  const metrics = caseStudyMetrics({ works, evidence, offline, people, memberId: 'me', chosen: [] })
  assert.equal(metrics.worksTotal, 3)
  assert.equal(metrics.assigned, 2)
  assert.equal(metrics.done, 1)
  assert.equal(metrics.doing, 1)
  assert.equal(metrics.planned, 0)
  assert.equal(metrics.deliverables, 1)
  assert.equal(metrics.files, 1)
  assert.equal(metrics.deliverableWorks, 2)
  assert.equal(metrics.reviewRequests, 1)
  assert.equal(metrics.reviewApprovals, 1)
  assert.equal(metrics.reviewChanges, 1)
  assert.equal(metrics.reviews, 3)
  assert.equal(metrics.offlineOwned, 3)
  assert.equal(metrics.offlineConfirmed, 1)
  assert.equal(metrics.offlinePending, 1)
  assert.equal(metrics.offlineCorrection, 1)
  assert.deepEqual(metrics.confirmedNames, ['지우'])
  assert.equal(metrics.offlineReviewed, 1)
  assert.equal(metrics.maxOfflineVersion, 2)
  assert.equal(padCount(6), '06')
  assert.equal(padCount(12), '12')
})

test('a member without snapshot arrays still gets counts from the chosen records', () => {
  const chosen = [
    { id: 'work:1', title: '할 일', summary: '작업 담당' },
    { id: 'event:1', title: '표지', summary: '결과물 등록' },
    { id: 'offline:o1:2', title: '현장 조사', summary: '팀원 확인 완료 · 현장 방문' },
    { id: 'offline:o2:1', title: '회의', summary: '수정 요청 · 회의 진행' },
  ]
  const metrics = caseStudyMetrics({ chosen, memberId: 'me' })
  assert.equal(metrics.assigned, 1)
  assert.equal(metrics.deliverableWorks, 1)
  assert.equal(metrics.offlineOwned, 2)
  assert.equal(metrics.offlineConfirmed, 1)
  assert.equal(metrics.offlineCorrection, 1)
  assert.equal(metrics.maxOfflineVersion, 2)
  assert.equal(metrics.reviews, 0)
  assert.deepEqual(metrics.confirmedNames, [])
})

test('editor text becomes per-line masks: paragraphs for background and a checklist for outcomes', () => {
  const result = '표지 시안을 도록 편집용으로 전달했습니다. [문서](https://team.test/x?token=PRIVATE)\n' +
    '- Node.js와 Next.js로 미리보기를 배포했습니다. me@example.test 010-1234-5678\n✓ 전시 제목과 기간을 보완했습니다.'
  assert.deepEqual(portfolioChecklist(result), [
    '표지 시안을 도록 편집용으로 전달했습니다. 문서',
    'Node.js와 Next.js로 미리보기를 배포했습니다.',
    '전시 제목과 기간을 보완했습니다.',
  ])
  assert.deepEqual(portfolioParagraphs('첫 줄 https://private.test/secret\n둘째 줄 me@example.test'), ['첫 줄', '둘째 줄'])
  assert.deepEqual(portfolioChecklist('\n  \n'), [])
})

test('peer review rows use chosen works only and resolve relations from real requests and confirmations', () => {
  const chosen = [
    { id: 'event:1', title: '표지 https://private.test/x', summary: '결과물 등록' },
    { id: 'event:4', title: '도록 편집', summary: '검토 승인' },
    { id: 'offline:o1:2', title: '현장 조사', summary: '팀원 확인 완료 · 인쇄소 방문' },
    { id: 'offline:o3:1', title: '초안 검토', summary: '수정 요청 · 일자 확인' },
    { id: 'work:w2', title: '도록 편집', summary: '작업 담당' },
  ]
  const rows = peerReviewRows({ chosen, allOffline: offline, allEvidence: evidence, works, requests, people, memberId: 'me' })
  assert.equal(rows.length, 5)
  assert.equal(rows[0].title, '표지')
  assert.ok(!JSON.stringify(rows).includes('private.test'))
  assert.deepEqual([rows[0].status, rows[0].relation, rows[0].detail], ['완료', '나', '결과물 등록'])
  assert.deepEqual([rows[1].status, rows[1].relation], ['승인', '민지 → 지우'])
  assert.deepEqual([rows[2].status, rows[2].relation, rows[2].detail, rows[2].tone], ['확인 완료', '민지 → 지우', '지우 확인 완료', 'ok'])
  assert.deepEqual([rows[3].status, rows[3].relation, rows[3].tone], ['수정 요청', '민지 → 지우', 'fix'])
  assert.deepEqual([rows[4].status, rows[4].relation, rows[4].tone], ['진행 중', '지우 → 민지', 'wait'])
  // Unchosen review activity and unrelated peers never enter the table.
  assert.ok(!JSON.stringify(rows).includes('면담') && !JSON.stringify(rows).includes('타인'))
})

test('record status labels cover every evidence type, offline versions and issue dates', () => {
  assert.equal(recordKind({ id: 'offline:o1:2', title: 'a', summary: '팀원 확인 대기 · b' }), 'offline')
  assert.equal(recordKind({ id: 'work:1', title: 'a', summary: '작업 작성 · 작업 담당' }), 'work')
  assert.equal(offlineFromRow({ id: 'offline:o1:2', title: 'a', summary: 'x' }, offline)?.id, 'o1')
  assert.equal(offlineFromRow({ id: 'event:1', title: 'a', summary: 'x' }, offline), undefined)
  assert.deepEqual(recordStatus({ id: 'e', title: '', summary: '검토 요청' }), { badge: '검토 요청', tone: 'wait', detail: '동료 검토 대기' })
  assert.deepEqual(recordStatus({ id: 'e', title: '', summary: '수정 요청' }), { badge: '수정 요청', tone: 'fix', detail: '수정 요청 발송' })
  assert.deepEqual(recordStatus({ id: 'offline:o2:1', title: '', summary: '팀원 확인 대기 · x' }, offline[1]), { badge: '확인 대기', tone: 'wait', detail: '팀원 확인 대기' })
  assert.deepEqual(recordStatus({ id: 'offline:o3:1', title: '', summary: '수정 요청 · x' }, offline[2]), { badge: '수정 요청', tone: 'fix', detail: '수정 요청 반영 필요' })
  assert.equal(workStateLabel('doing'), '진행 중')
  assert.equal(workStateLabel(undefined), '')
  assert.equal(formatIssueDate(new Date(2026, 0, 5)), '2026.01.05')
})
