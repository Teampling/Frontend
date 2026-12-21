import assert from 'node:assert/strict'
import test from 'node:test'
import { inflateRawSync } from 'node:zlib'
import { build } from 'esbuild'
import { createRequire } from 'node:module'

// Bundle the pure portfolio helpers the same way the app does so the model and the
// Word export share the exact masking and calculation paths used by the screen preview.
const require = createRequire(import.meta.url)
const { outputFiles } = await build({
  stdin: { loader: 'ts', resolveDir: new URL('../', import.meta.url).pathname,
    contents: "export * from './src/coordination/portfolioDocument'; export { buildPortfolioDocxBlob, createPortfolioDocx, portfolioDocxName } from './src/coordination/portfolioDocx'" },
  bundle: true, write: false, platform: 'node', format: 'cjs', loader: { '.css': 'empty' },
})
const mod = { exports: {} }
new Function('module', 'exports', 'require', outputFiles[0].text)(mod, mod.exports, require)
const { buildPortfolioModel, buildPortfolioDocxBlob, createPortfolioDocx, portfolioDocxName } = mod.exports

const people = [{ id: 'me', name: '민지' }, { id: 'peer', name: '지우' }]
const work = (id, title, state, assignee_ids) => ({ id, title, state, assignee_ids,
  end_date: '2026-05-01', can_edit_dependencies: false, blocked: false, overdue: false })
const works = [
  work('w1', '표지 디자인', 'done', ['me']),
  work('w2', '도록 편집', 'doing', ['me', 'peer']),
]
const evidence = [
  { id: 'result:x', title: '표지 https://private.test/image', summary: '결과물 등록' },
  { id: 'review:x', title: '목차', summary: '검토 승인' },
]
const offline = [
  { id: 'o1', owner_id: 'me', reviewer_id: 'peer', title: '현장 조사', summary: '인쇄소 방문 https://private.test', status: 'confirmed', correction: '', version: 2 },
  { id: 'o2', owner_id: 'me', reviewer_id: 'peer', title: '초안 검토', summary: '동료 초안 검토', status: 'correction', correction: '일자 확인 me@example.test', version: 1 },
]
const chosen = [
  { id: 'result:x', title: '표지', summary: '결과물 등록' },
  { id: 'offline:o1:2', title: '현장 조사', summary: '팀원 확인 완료 · 인쇄소 방문' },
  { id: 'review:x', title: '목차', summary: '검토 승인' },
]
const source = {
  projectName: '동네 기록 전시 https://internal.test/file', projectId: 'p', memberId: 'me', period: '2026.03.02 – 2026.05.31',
  description: '골목의 변화를 사진과 글로 소개하는 전시입니다.', people, works, requests: [], allEvidence: evidence, allOffline: offline, chosen,
}
const edits = {
  context: '웹에서 고친 배경 첫 줄 https://private.test/x\n둘째 줄 me@example.test 010-1234-5678',
  dates: '2026.03.02 – 2026.05.31', author: '편집자 me@example.test', role: '도록 편집과 표지 디자인',
  draft: { source: JSON.stringify(chosen), action: '웹에서 고친 핵심 문제 010-1234-5678', result: '첫 번째 성과 https://private.test\n- 두 번째 성과 Node.js와 Next.js' },
  titleOverride: '웹에서 고친 전시 제목 https://private.test/title',
  cards: { 'result:x': { title: '웹에서 고친 표지 제목 private.test', summary: '웹에서 고친 기여 요약입니다. me@example.test' } },
}

function unzipEntry(buffer, target) {
  const view = new DataView(buffer)
  const bytes = new Uint8Array(buffer)
  let eocd = -1
  for (let i = bytes.length - 22; i >= Math.max(0, bytes.length - 22 - 65535); i--) {
    if (view.getUint32(i, true) === 0x06054b50) { eocd = i; break }
  }
  assert.ok(eocd >= 0, 'zip end of central directory present')
  const count = view.getUint16(eocd + 10, true)
  let offset = view.getUint32(eocd + 16, true)
  for (let index = 0; index < count; index++) {
    assert.equal(view.getUint32(offset, true), 0x02014b50, 'zip central directory entry')
    const method = view.getUint16(offset + 10, true)
    const compressed = view.getUint32(offset + 20, true)
    const nameLength = view.getUint16(offset + 28, true)
    const extraLength = view.getUint16(offset + 30, true)
    const commentLength = view.getUint16(offset + 32, true)
    const localOffset = view.getUint32(offset + 42, true)
    const name = new TextDecoder().decode(bytes.subarray(offset + 46, offset + 46 + nameLength))
    if (name === target) {
      const localNameLength = view.getUint16(localOffset + 26, true)
      const localExtraLength = view.getUint16(localOffset + 28, true)
      const start = localOffset + 30 + localNameLength + localExtraLength
      const raw = bytes.subarray(start, start + compressed)
      return method === 0 ? new TextDecoder().decode(raw) : new TextDecoder().decode(inflateRawSync(raw))
    }
    offset += 46 + nameLength + extraLength + commentLength
  }
  throw new Error(`zip entry missing: ${target}`)
}

test('inline edits stay masked and drive the same model for preview, print and Word', () => {
  const model = buildPortfolioModel(source, edits)
  assert.equal(model.title, '웹에서 고친 전시 제목')
  assert.deepEqual(model.background, ['웹에서 고친 배경 첫 줄', '둘째 줄'])
  assert.equal(model.actionText, '웹에서 고친 핵심 문제')
  assert.deepEqual(model.resultItems, ['첫 번째 성과', '두 번째 성과 Node.js와 Next.js'])
  assert.equal(model.contributions[0].title, '웹에서 고친 표지 제목')
  assert.equal(model.contributions[0].summary, '웹에서 고친 기여 요약입니다.')
  assert.equal(model.reviews[0].title, '웹에서 고친 표지 제목')
  assert.equal(model.authorName, '편집자')
  assert.equal(model.offline.length, 1)
  assert.equal(model.offline[0].correction, undefined)
  assert.equal(model.offline[0].confirmed, true)
  assert.ok(!/https?:|private\.test|internal\.test|example\.test|010-1234-5678/.test(JSON.stringify(model)), 'private text stayed masked in the model')
})

test('a changed record selection holds the old draft until it is explicitly re-approved', () => {
  const nextChosen = [{ id: 'review:x', title: '목차', summary: '검토 승인' }]
  const model = buildPortfolioModel({ ...source, chosen: nextChosen }, edits)
  assert.equal(model.changed, true)
  assert.equal(model.actionText, model.suggestion)
  assert.deepEqual(model.resultItems, [])
  assert.equal(model.contributions.length, 1)
})

test('the Word export builds a valid three-page docx with tables and the edited content', async () => {
  const model = buildPortfolioModel(source, edits)
  const blob = await buildPortfolioDocxBlob(model)
  assert.equal(blob.type, 'application/vnd.openxmlformats-officedocument.wordprocessingml.document')
  assert.ok(blob.size > 4000, 'docx blob has size')
  const buffer = await blob.arrayBuffer()
  const bytes = new Uint8Array(buffer)
  assert.deepEqual([...bytes.subarray(0, 2)], [0x50, 0x4b], 'docx is a zip package')

  const documentXml = unzipEntry(buffer, 'word/document.xml')
  assert.ok(documentXml.startsWith('<?xml'), 'document.xml is XML')
  const contentTypes = unzipEntry(buffer, '[Content_Types].xml')
  assert.match(contentTypes, /wordprocessingml\.document\.main\+xml/)
  assert.ok(unzipEntry(buffer, 'word/styles.xml').includes('<w:styles'))

  for (const expected of [
    'Teampling Verified Portfolio', '팀플링 검증 포트폴리오', 'CASE STUDY', '프로젝트 기간', '팀 구성 · 2인', '내 역할',
    '기여 지표', '담당 할 일', '제출 산출물', '동료 검토 이력', '오프라인 기여',
    'Case Study', '프로젝트 배경', '내가 맡은 핵심 문제', '성과 요약', '대표 산출물',
    '인쇄소 방문', '목차', '검토 승인', '동료 검토·승인 이력', '승인·검토 결과', 'PROJECT ID p', '발급일', 'teampling.kro.kr',
    '실제 작업 기록', '동료 검토 · 승인', '팀원 확인',
    '웹에서 고친 전시 제목', '웹에서 고친 배경 첫 줄', '둘째 줄', '웹에서 고친 핵심 문제', '첫 번째 성과', '두 번째 성과',
    '웹에서 고친 표지 제목', '웹에서 고친 기여 요약입니다.',
  ]) assert.ok(documentXml.includes(expected), `docx document missing: ${expected}`)

  const pageBreaks = (documentXml.match(/<w:br w:type="page"\/>|<w:br w:type="page" \/>/g) ?? []).length
  assert.equal(pageBreaks, 2, 'three pages are separated by two page breaks')
  assert.ok((documentXml.match(/<w:tbl>/g) ?? []).length >= 8, 'document uses editable Word tables')
  assert.ok((documentXml.match(/<w:tc>/g) ?? []).length >= 20, 'tables are divided into cells')
  assert.ok(!/private\.test|internal\.test|example\.test|010-1234-5678/.test(documentXml), 'docx masks private text')
  assert.ok(!/<w:t>[^<]*https?:/.test(documentXml), 'docx contains no URLs')
})

test('Word file names are safe for the browser download', () => {
  const model = buildPortfolioModel(source, edits)
  assert.equal(portfolioDocxName(model), '웹에서 고친 전시 제목_Teampling_포트폴리오.docx')
  const unsafe = buildPortfolioModel(source, { ...edits, titleOverride: 'a/b:c?d*e"f<g>h|i' })
  assert.equal(portfolioDocxName(unsafe), 'a b c d e f g h i_Teampling_포트폴리오.docx')
})
