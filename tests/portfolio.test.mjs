import assert from 'node:assert/strict'
import test from 'node:test'
import { contributionStory, portfolioText, selectedEvidence } from '../src/coordination/evidence.ts'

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
