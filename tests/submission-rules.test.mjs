import assert from 'node:assert/strict'
import test from 'node:test'
import * as rules from '../src/submission/rules.ts'
const { kstValue, propose } = rules

test('shows source units and an exact size excess, falling back to bytes for strict legacy limits', () => {
  const { fileSizeSummary, sizeInput, sizeInBytes } = rules
  const source = 'PDF 5 MB 이하\nPPTX 8 MiB 이하'
  assert.deepEqual(sizeInput(5_000_000, source), { amount: '5', unit: 'MB', strict: false })
  assert.deepEqual(sizeInput(5_242_879, 'PDF 5 MiB 미만'), { amount: '5', unit: 'MiB', strict: true })
  assert.deepEqual(sizeInput(5_242_879, ''), { amount: '5242879', unit: 'B', strict: false })
  assert.equal(fileSizeSummary(741_430, 5_242_880, 'PDF 5 MiB 이하'), '약 0.71 MiB / 최대 5 MiB')
  assert.match(fileSizeSummary(5_000_001, 5_000_000, source), /1바이트 초과/)
  assert.equal(sizeInBytes('0.000001', 'MB'), 1)
  assert.equal(sizeInBytes('10.01', 'MiB'), null)
})

test('blocks blank text, invalid KST input, missing members and unsupported file constraints', () => {
  const valid = { source: '원문', deadline: '2026-12-24T23:59', destination: 'LMS', submitter_id: 'leader', backup_id: null,
    conditions: [{ ...rules.newCondition('file', '보고서'), id: 'id', work_id: null, event_id: null }] }
  const issues = plan => rules.planIssues({ ...valid, ...plan }, ['leader'])
  assert.equal(issues({}).length, 0)
  assert.deepEqual(issues({ destination: '' }), [])
  assert.equal(issues({ source: ' ', destination: ' ', deadline: '2026-02-30T23:59', submitter_id: 'former' }).length, 3)
  assert.deepEqual(issues({ source: ' ', deadline: '2026-02-30T23:59', submitter_id: 'former' }), [
    '안내 원문을 입력하세요.', '유효한 완료 마감을 한국 시간으로 입력하세요.', '현재 팀원 중 완료 담당자를 선택하세요.',
  ])
  for (const changes of [{ label: ' ' }, { format: 'pptx' }, { filename: 'path/file.pdf' }, { max_bytes: NaN }, { event_id: 'event' }]) {
    assert.ok(issues({ conditions: [{ ...valid.conditions[0], ...changes }] }).length, JSON.stringify(changes))
  }
})

test('proposes team files and individual confirmations from Korean instructions', () => {
  const draft = propose('팀별 제출\n파일명: 3조_최종.pdf\n형식 PDF, 10MB 이하\n마감: 2026년 12월 21일 오후 5시\n제출처: LMS\n각자 기여도를 제출하세요.\n공유 링크를 제출하세요.')
  assert.equal(draft.deadline, '2026-12-21T17:00')
  assert.equal(draft.destination, 'LMS')
  assert.deepEqual(draft.conditions.map(item => item.kind), ['file', 'individual', 'link'])
  assert.equal(draft.conditions[0].filename, '3조_최종.pdf')
  assert.equal(draft.conditions[0].max_bytes, 10_000_000)
})

test('leaves invalid dates blank and treats local input as KST', () => {
  assert.equal(propose('마감: 2026-02-30 17:00').deadline, '')
  assert.equal(kstValue('2026-12-21T08:00:00Z'), '2026-12-21T17:00')
})

test('keeps individual file instructions personal and prefers the labeled deadline', () => {
  const draft = propose('OT: 2026-12-15 13:00\n마감: 2026-12-21 18:30\n각자 PDF 파일을 제출하세요.')
  assert.equal(draft.deadline, '2026-12-21T18:30')
  assert.deepEqual(draft.conditions.map(item => item.kind), ['individual'])
})

test('rounds strict and inclusive submission limits to the last allowed byte', () => {
  const maxBytes = instruction => propose('팀별 PDF 제출 ' + instruction).conditions[0].max_bytes
  assert.equal(maxBytes('1.1 MiB 미만'), 1_153_433)
  assert.equal(maxBytes('1.1 MiB 이하'), 1_153_433)
  assert.equal(maxBytes('1 MiB 미만'), 1_048_575)
  assert.equal(maxBytes('1 MiB 이하'), 1_048_576)
  assert.equal(maxBytes('5 MB 이하'), 5_000_000)
  assert.equal(maxBytes('5 MiB 이하'), 5_242_880)
})

for (const separator of [', ', '\n']) {
  test(`keeps mixed submission evidence for separator ${JSON.stringify(separator)}`, () => {
    const source = ['팀별 PDF·PPTX 각 5MB 이하', '개인 소감문은 각자 제출', '마감 12/24 23:59', '제출처는 LMS 과제함'].join(separator)
    const draft = propose(source)
    assert.deepEqual(draft.conditions.map(({kind, label, format, max_bytes}) => ({kind, label, format, max_bytes})), [
      {kind: 'file', label: 'PDF 완료 파일', format: 'pdf', max_bytes: 5_000_000},
      {kind: 'team', label: 'PPTX 완료 파일', format: null, max_bytes: null},
      {kind: 'individual', label: '개인 소감문은 각자 제출', format: null, max_bytes: null},
    ])
    assert.equal(draft.destination, 'LMS 과제함')
    assert.equal(draft.deadline, '')
    assert.ok(draft.notices.some(({source}) => source.includes('12/24')))
    assert.ok(draft.evidence[1].note.includes('직접 확인'))
  })
}

test('parses explicitly labeled dates, noon and midnight, without borrowing the year or deadline from another item', () => {
  assert.equal(propose('마감은 2026.12.24.(목) 오후 12시, LMS에 제출').deadline, '2026-12-24T12:00')
  assert.equal(propose('2026년 12월 25일 오전 12시까지 학교 LMS에 제출').deadline, '2026-12-25T00:00')
  assert.equal(propose('제출 예정: 2026-12-24 23:59').deadline, '')
  assert.equal(propose('마감: 2026-12-24 23:59 UTC').deadline, '')
  assert.equal(propose('마감: 2026-12-24 23:59 또는 2026-12-25 17:00').deadline, '')
  assert.equal(propose('마감: 2026-12-24').deadline, '')
  assert.equal(propose('마감: 2026-12-24 23:59 KST').deadline, '2026-12-24T23:59')
})

test('inline destination stops before the next field and multiple destinations stay unfilled', () => {
  assert.equal(propose('제출처: https://lms.example.edu/assignments/3 마감: 2026-12-24 23:59').destination,
    'https://lms.example.edu/assignments/3')
  assert.equal(propose('LMS에 제출, 마감은 2026-12-24 23:59').destination, 'LMS')
  assert.equal(propose('제출처: LMS 또는 이메일').destination, '')
  assert.equal(propose('제출처: LMS\n제출처: 이메일').destination, '')
})

test('keeps alternative formats and unscoped or unsupported limits as manual reviews, not mandatory file checks', () => {
  const alternative = propose('PDF 또는 PPTX로 제출, 5 MB 이하')
  assert.deepEqual(alternative.conditions.map(({kind, format}) => [kind, format]), [['team', null]])
  assert.equal(propose('팀별 PDF·PPTX 5 MB 이하').conditions[0].max_bytes, null)
  assert.equal(propose('팀별 PDF 20 MB 이하').conditions[0].max_bytes, null)
  assert.equal(propose('PPTX 5 MB 이하').conditions[0].kind, 'team')
  assert.equal(propose('공지 사항을 읽으세요.').conditions.length, 0)
})

test('comma-separated format choices are manual rather than separate mandatory files', () => {
  for (const choices of ['PDF, 또는 PPTX 제출', 'PDF 또는, PPTX 제출', 'PDF, PPTX 중 하나 제출',
    'PDF, PNG, PPTX 중 하나 제출', 'PDF, PPTX, 둘 중 하나 제출', 'PDF, PPTX, 택 1']) {
    const draft = propose(`${choices}\n별도 WEBP 제출`)
    assert.deepEqual(draft.conditions.map(({ kind, format }) => [kind, format]), [['file', 'webp'], ['team', null]], choices)
    assert.equal(draft.evidence[1].source, choices)
  }
  const independent = propose('PDF 제출, PNG 또는 PPTX 제출')
  assert.deepEqual(independent.conditions.map(({ kind, format }) => [kind, format]), [['file', 'pdf'], ['team', null]])
})

test('reviews the exact UX-41 one-line notice and recognizes the LMS even before the filename', () => {
  const raw = '12월 24일 밤 11시 59분까지 LMS에 최종본.pdf와 발표자료.pptx 올려 주세요. 5MB 이하, 개인별 소감문도 제출해 주세요.'
  for (const source of [raw, raw.replace('LMS에 ', 'LMS에\n').replace(' 5MB', '\n5MB').replace(', 개인별', '\n개인별')]) {
    const draft = propose(source)
    assert.equal(draft.destination, 'LMS')
    assert.equal(draft.deadline, '')
    assert.deepEqual(draft.conditions.map(({kind, label, filename, max_bytes}) => [kind, label, filename, max_bytes]), [
      ['file', '최종본.pdf', '최종본.pdf', null], ['team', '발표자료.pptx', null, null], ['individual', '개인별 소감문도 제출해 주세요', null, null],
    ])
    assert.ok(draft.notices.some(({source}) => source.includes('5MB 이하')))
  }
})

test('uses a standalone timestamp in a structured notice and only interprets unambiguous local times', () => {
  assert.equal(propose('팀별 PNG 파일 제출 5 MB 이하\n제출처: 교내 수업 게시판\n2026-12-24 23:59').deadline, '2026-12-24T23:59')
  assert.equal(propose('마감: 2026년 12월 24일 밤 11시 59분').deadline, '2026-12-24T23:59')
  assert.equal(propose('마감: 2026-12-24T23:59+09:00').deadline, '2026-12-24T23:59')
  assert.equal(propose('마감: 2026-12-24 23:59Z').deadline, '')
  assert.equal(propose('마감: 2026-12-24 23:59 12/25 17:00').deadline, '')
})

test('does not assume Korean time when a comma separates the deadline from its UTC qualifier', () => {
  for (const source of ['마감: 2026-12-24 23:59, UTC, 제출처: LMS', '2026-12-24 23:59, UTC 기준']) {
    const draft = propose(source)
    assert.equal(draft.deadline, '', source)
    assert.ok(draft.notices.some(item => item.source.includes('UTC') && item.note.includes('마감')), source)
  }
  const draft = propose('마감: 2026-12-24 23:59, KST, 제출처: LMS')
  assert.equal(draft.deadline, '2026-12-24T23:59')
  assert.equal(draft.destination, 'LMS')
})

test('leaves a deadline with multiple clock times for manual review', () => {
  for (const time of ['09:00~17:00', '09:00 – 17:00', '오전 9시부터 오후 5시까지', '09:00, 17:00', '09:00-17:00']) {
    const draft = propose(`마감: 2026-12-24 ${time}, 제출처: LMS`)
    assert.equal(draft.deadline, '', time)
    assert.ok(draft.notices.some(item => item.source.includes(time) && item.note.includes('마감')), time)
    assert.equal(draft.destination, 'LMS')
  }
})

test('does not turn reference formats, total capacity, or examples into enforced rules', () => {
  assert.equal(propose('팀별 PDF 1,500 KB 이하').conditions[0].max_bytes, 1_500_000)
  assert.equal(propose('팀별 PDF 전체 합계 5 MB 이하').conditions[0].max_bytes, null)
  assert.equal(propose('예시: PDF 또는 PPTX').conditions.length, 0)
  assert.equal(propose('제출처: https://lms.example.edu/help.pdf').conditions.length, 0)
})

test('does not borrow deadlines or trailing size limits from an individual submission', () => {
  const draft = propose('팀별 PDF를 올리세요. 개인 소감문 마감: 2026-12-24 23:59')
  assert.equal(draft.deadline, '')
  assert.equal(propose('팀별 PDF, 개인별 PPTX, 5 MB 이하').conditions[0].max_bytes, null)
})

test('scopes an explicit per-file cap to the named file or group instead of every file', () => {
  const sizes = source => propose(source).conditions.map(({ format, max_bytes }) => [format, max_bytes])
  assert.deepEqual(sizes('PDF 파일당 5 MB 이하, PNG 제출'), [['pdf', 5_000_000], ['png', null]])
  assert.deepEqual(sizes('PDF 끝판.pdf, PNG·WEBP 각각 4 MB 이하'),
    [['pdf', null], ['png', 4_000_000], ['webp', 4_000_000]])
  assert.deepEqual(sizes('PDF, PNG, 각각 5 MB 이하'), [['pdf', 5_000_000], ['png', 5_000_000]])
  assert.deepEqual(sizes('PDF 제출, PNG 3 MB 이하'), [['pdf', null], ['png', 3_000_000]])
})

test('leaves an unattached or ambiguous cap for manual review', () => {
  for (const source of ['PDF 파일 제출. 5 MB 이하', 'PDF, 제출처: LMS, 파일당 5 MB 이하',
    'PDF, PNG, 5 MB 이하', 'PDF 제출, PPTX, 5 MB 이하',
    '보고서.pdf, 표지.pdf, PDF 5 MB 이하', 'PDF 제출, LMS에서 5 MB 이하 지원']) {
    const draft = propose(source)
    assert.ok(draft.conditions.some(item => item.kind === 'file'), source)
    assert.ok(draft.conditions.every(item => item.max_bytes === null), source)
    assert.ok(draft.notices.some(item => item.source.includes('5 MB 이하') && item.note.includes('용량')), source)
  }
})

test('does not use a personal format for the team and handles supported and unsupported filenames separately', () => {
  assert.deepEqual(propose('팀별 PDF와 개인 PPTX 소감문 제출').conditions.map(({kind, format}) => [kind, format]),
    [['file', 'pdf'], ['individual', null]])
  const draft = propose('팀별 파일명: 보고서.pdf, 발표자료.pptx')
  assert.deepEqual(draft.conditions.map(({kind, filename}) => [kind, filename]), [['file', '보고서.pdf'], ['team', null]])
})

test('validates manual file names against actual accepted uploads and matching types', () => {
  const plan = { source: '원문', deadline: '2026-12-24T23:59', destination: 'LMS', submitter_id: 'lead', backup_id: null }
  const issues = (filename, format) => rules.planIssues({ ...plan, conditions: [{ ...rules.newCondition('file', '파일'), filename, format }] }, ['lead'])
  for (const [filename, format] of [['final.pptx', null], ['final.png', 'pdf'], ['final.jpeg', 'jpg'], ['final', null]]) {
    assert.ok(issues(filename, format).length, filename)
  }
  for (const [filename, format] of [['final.PDF', null], ['final.jpeg', 'jpeg'], ['final.jpg', 'jpg'], [null, 'pdf']]) {
    assert.deepEqual(issues(filename, format), [], filename)
  }
})

test('proposal notes use 해요체, not 합니다체', () => {
  const draft = propose('예시: PDF 또는 PPTX\n공지 사항을 읽으세요.\n마감: 2026-12-24')
  for (const notice of draft.notices) assert.doesNotMatch(notice.note, /니다/)
})

test('plan editor is one simple form that keeps draft messaging and hides the legacy source fields', async () => {
  const { build } = await import('esbuild')
  const { createRequire } = await import('node:module')
  const { createElement } = await import('react')
  const { renderToStaticMarkup } = await import('react-dom/server')
  const { outputFiles } = await build({
    entryPoints: ['src/submission/PlanEditor.tsx'], bundle: true, write: false, platform: 'node',
    format: 'cjs', jsx: 'automatic', external: ['react'], loader: { '.css': 'empty' },
  })
  const mod = { exports: {} }
  new Function('module', 'exports', 'require', outputFiles[0].text)(mod, mod.exports, createRequire(import.meta.url))
  const plan = { source: '', source_verified: false, deadline: '', destination: '', submitter_id: '', backup_id: null, conditions: [] }
  const html = renderToStaticMarkup(createElement(mod.exports.PlanEditor, {
    status: { members: ['me'], candidates: [], plan: null }, plan, setPlan: () => {}, name: id => id,
    save: () => {}, cancel: () => {}, busy: false, stale: false, saveBlocked: false, focusCondition: null,
    draftNote: '편집 내용은 초안으로 자동 저장돼요.',
  }))
  assert.match(html, /<h2>완료 조건 설정<\/h2>/)
  assert.match(html, /초안으로 자동 저장/)
  assert.match(html, /id="submission-deadline"/)
  assert.match(html, /id="submission-owner"/)
  assert.match(html, /id="submission-backup"/)
  assert.match(html, />항목 추가<\/button>/)
  assert.match(html, />저장<\/button>/)
  assert.match(html, />취소<\/button>/)
  assert.doesNotMatch(html, /안내 원문|원문에서 조건 제안|다음:|이전|대조했어요/)
  assert.doesNotMatch(html, /<details|제출|submission-destination/)
  assert.doesNotMatch(html, /니다/)
})
