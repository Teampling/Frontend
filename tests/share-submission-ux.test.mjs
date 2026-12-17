import test from 'node:test'
import assert from 'node:assert/strict'
import { build } from 'esbuild'
import { createRequire } from 'node:module'

async function load(entry) {
  const result = await build({ entryPoints: ['src/' + entry], bundle: true, write: false, packages: 'external',
    format: 'cjs', platform: 'node', jsx: 'automatic', loader: { '.css': 'empty' }, define: { 'import.meta.env': '{}' } })
  const mod = { exports: {} }
  new Function('module', 'exports', 'require', result.outputFiles[0].text)(mod, mod.exports, createRequire(import.meta.url))
  return mod.exports
}
const share = await load('projects/ProgressShare.tsx')
const now = new Date('2026-12-15T12:00+09:00')
const work = { id: 'a', title: '인쇄본', status: '진행 중', due: '2026-12-15', assignee_ids: ['one'],
  end_date: '2026-12-15T16:30+09:00', reviewer_id: 'two', review_status: 'requested', detail: '비밀 메모' }
const project = { id: 'p', name: '졸업전시', member_records: [{ id: 'one', username: '하늘' }, { id: 'two', username: '서윤' }],
  tasks: [work, { ...work, id: 'b', title: '도록', assignee_ids: [], review_status: 'none' },
    { ...work, id: 'c', title: '캡션', due: '2026-12-16', review_status: 'none', all_day: true },
    { ...work, id: 'd', title: '현수막', status: '완료', review_status: 'approved', updated_at: '2026-12-15T08:30+09:00' }],
  dependencies: [{ work_id: 'b', upstream_id: 'c' }] }
const options = { mode: 'today', ids: ['a', 'b'], names: [], includeProject: false }

test('one timed action per task, reviewer opt-in, dependencies and no invented assignee', () => {
  const text = share.progressText(project, now, options)
  assert.equal(text.split('\n').length, 3)
  assert.match(text, /인쇄본 \(할 일 마감: 오늘 16:30\) → 검토자/)
  assert.match(text, /도록.*담당.*캡션.*먼저/)
  assert.doesNotMatch(text, /서윤|하늘|졸업전시|비밀|0건|서울 기준/)
  const named = share.progressText(project, now, { ...options, names: ['two'], includeProject: true })
  assert.match(named, /졸업전시/)
  assert.match(named, /서윤님.*검토/)
  assert.doesNotMatch(named, /하늘/)
})

test('modes, urgent order, more than six choices, pinning and redaction', () => {
  const many = { ...project, tasks: [...project.tasks, ...Array.from({ length: 7 }, (_, i) => ({ ...work,
    id: 'more' + i, title: '출력' + i, review_status: 'none' })), { ...work, id: 'late', due: '2026-12-14', all_day: true }] }
  const rows = share.shareRows(many, now, 'today')
  assert.deepEqual(rows.slice(0, 2).map(row => row.id), ['late', 'a'])
  assert.ok(rows.length > 7)
  assert.deepEqual(share.defaultRows(share.shareRows(project, now, 'today')), ['a', 'b'])
  assert.deepEqual(share.defaultRows(share.shareRows(project, now, 'meeting')).sort(), ['a', 'b', 'c', 'd'])
  const text = share.progressText(many, now, { ...options, ids: ['a', 'more6'], pin: 'more6' })
  assert.match(text.split('\n')[1], /출력6/)
  const danger = { ...project, name: '홈 docs.test/xyz', tasks: [{ ...work, title: '초안 내선 1234 test.ac.kr/form 010-1234-5678 서윤 a@b.co' }] }
  const safe = share.progressText(danger, now, { ...options, includeProject: true })
  assert.doesNotMatch(safe, /1234|docs|test|5678|서윤|@/)
  assert.match(safe, /비공개/)
})

test('re-review, deleted work and deadline rollover are visible before copy, edits stay exact', () => {
  const old = { ...project, tasks: [{ ...work, review_status: 'changes' }, project.tasks[1]] }
  const changed = share.shareChanges(old, project, now, now, options)
  assert.match(changed[0], /이전: .*인쇄본.*수정.*다시 검토[^\n]*\n변경: .*인쇄본.*검토 부탁해요/)
  assert.match(share.shareChanges(project, old, now, new Date('2026-12-16T01:00+09:00'), options).join(' '), /지남/)
  assert.match(share.shareChanges(project, { ...project, tasks: [] }, now, now, options).join(' '), /삭제/)
  assert.equal(share.progressText(project, now, { ...options, draft: '수동\n편집 ' }), '수동\n편집 ')
})

test('meeting recap reserves room for recently updated completed work without assuming when it was finished', () => {
  const meeting = { ...project, tasks: [...project.tasks,
    ...Array.from({ length: 8 }, (_, i) => ({ ...work, id: 'urgent-' + i })),
    { ...project.tasks.at(-1), id: 'unknown', title: '언제 완료했는지 모름', updated_at: null },
  ] }
  const rows = share.shareRows(meeting, now, 'meeting')
  const ids = share.defaultRows(rows, 'meeting')
  assert.equal(ids.length, 6)
  assert.ok(ids.includes('d'))
  assert.ok(!ids.includes('unknown'))
  const text = share.progressText(meeting, now, { ...options, mode: 'meeting', ids })
  assert.match(text, /^회의 후 정리\n/)
  assert.match(text, /\n완료 · 현수막(?:\n|$)/)
  assert.doesNotMatch(text, /결정|오늘 완료|언제 완료했는지 모름/)
})

test('requests do not assign work to a subset of assignees or invent a deadline for the reviewer', () => {
  const assigned = { ...work, assignee_ids: ['one', 'two'], review_status: 'none' }
  const shared = share.progressText({ ...project, tasks: [assigned] }, now, { ...options, names: ['one'] })
  assert.match(shared, /하늘님과 다른 담당자분들/)
  assert.doesNotMatch(shared, /서윤/)
  const review = share.progressText({ ...project, tasks: [work] }, now, options)
  assert.match(review, /인쇄본 \(할 일 마감: 오늘 16:30\) → 검토자/)
})

test('chat source text and contact labels stay out of generated copy', () => {
  const sensitive = { ...project, tasks: [
    { ...work, title: '비밀 대화 문구', source_message_id: 'msg', work_number: 5 },
    { ...work, id: 'b', title: '발표 자료 자료.한국/확인 내선번호 42 02)123-4567 1234 내선', review_status: 'none' },
  ] }
  const text = share.progressText(sensitive, now, options)
  assert.match(text, /대화에서 만든 할 일 #5/)
  assert.doesNotMatch(text, /비밀 대화 문구|자료\.한국|내선|42|4567|1234/)
})

test('contact redaction removes whole labeled and unlabelled phone numbers, not just a prefix', () => {
  const snapshot = { ...project, tasks: [
    { ...work, title: '포스터 전화 +82 (0)10 1234 5678' },
    { ...work, id: 'b', title: '표지 연락처: 010 2222 3333 / 02-456-7890' },
  ] }
  const text = share.progressText(snapshot, now, options)
  assert.match(text, /포스터.*\[비공개\]/)
  assert.match(text, /표지.*\[비공개\]/)
  assert.doesNotMatch(text, /\+82|\(0\)|010|1234|5678|2222|3333|456-|7890/)
})

test('labeled contacts redact entire digit groups without removing ordinary title numbers', () => {
  const labels = [
    ['포스터 내선번호 12 34 · 2차 인쇄', '포스터 [비공개] · 2차 인쇄'],
    ['초안 전화번호: ＋８２ (０)２ / １２-３４', '초안 [비공개]'],
    ['도록 연락처 (12)34.56 · 보관 12부', '도록 [비공개] · 보관 12부'],
    ['캡션 12 34번 내선 · 3안', '캡션 [비공개] · 3안'],
    ['배너 ext. #12–34 · 2안', '배너 [비공개] · 2안'],
    ['context 2026 · 전화 회의 2차', 'context 2026 · 전화 회의 2차'],
  ]
  for (const [title, expected] of labels) {
    const text = share.progressText({ ...project, tasks: [{ ...work, title }] }, now, options)
    assert.ok(text.includes(expected), `${JSON.stringify(title)} → ${JSON.stringify(text)}`)
  }
})

test('next deadline skips work without a deadline', () => {
  const noDeadline = { ...work, id: 'unknown', due: '', end_date: '', review_status: 'none' }
  const date = { ...work, id: 'next', due: '2026-12-16', end_date: '2026-12-16T15:30+09:00', review_status: 'none' }
  const snapshot = { ...project, tasks: [noDeadline, date] }
  assert.equal(share.nextDeadline(share.shareRows(snapshot, now, 'today'))?.id, 'next')
  assert.equal(share.nextDeadline(share.shareRows({ ...snapshot, tasks: [noDeadline] }, now, 'today')), undefined)
})
