import { createRoot } from 'react-dom/client'
import { replaceSession } from '../../src/api/client'
import { SubmissionPage } from '../../src/submission/SubmissionPage'
import '../../src/styles.css'

const width = innerWidth
const root = createRoot(document.getElementById('root'))
const check = (ok, message) => { if (!ok) throw Error(message) }
const find = selector => document.querySelector(selector)
const button = text => [...document.querySelectorAll('button')].find(b => b.innerText === text)
async function until(read, why) {
  for (let i = 0; i < 100; i++) {
    const value = read()
    if (value) return value
    await new Promise(resolve => setTimeout(resolve, 15))
  }
  throw Error(why)
}
function fits() {
  check(document.documentElement.scrollWidth <= width, '가로 넘침 ' + width)
}
replaceSession({ access_token: 'fixture', refresh_token: 'fixture' })
const status = { members: ['lead', 'me'], can_edit: true, plan: null, revision: 1, candidates: [], checks: [] }
window.fetch = async (url, init) => {
  check(url.endsWith('/submission') && (init.method ?? 'GET') === 'GET', 'unexpected request')
  return Response.json({ data: status })
}
const render = memberId => root.render(<SubmissionPage project={{ id: 'p', leader_id: 'lead', tasks: [] }}
  memberId={memberId} reload={async () => {}} />)

async function run() {
  render('lead')
  const start = await until(() => button('완료 조건 설정'), '설정 시작')
  check(document.body.innerText.includes('완료 점검') && document.body.innerText.includes('안내 원문과 팀의 결과물을 비교해'), '완료 점검 안내')
  check(!document.body.innerText.includes('제출'), '제출 용어 제거')
  check(find('.submission-guide').innerText.includes('팀장'), '역할 안내')
  fits()
  start.click()
  const source = await until(() => find('#submission-source'), '원문 입력')
  Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, 'value').set.call(source, '팀별 PDF 제출\n'.repeat(40))
  source.dispatchEvent(new Event('input', { bubbles: true }))
  await until(() => !button('원문에서 조건 제안').disabled, '원문 반영')
  button('다음: 낼 것과 담당').click()
  await until(() => button('직접 항목 추가')?.offsetWidth, '항목 추가')
  button('직접 항목 추가').click()
  const kind = await until(() => find('.submission-condition select'), '확인 방법')
  for (const [value, hint] of [['team', '팀원 한 명'], ['individual', '팀원 모두'], ['link', '올린 사람 외의 팀원'], ['file', '검토 승인']]) {
    kind.value = value
    kind.dispatchEvent(new Event('change', { bubbles: true }))
    await until(() => find('.submission-condition').innerText.includes(hint), value)
    if (['link', 'file'].includes(value)) check(find('[data-condition-result]')?.offsetWidth, '결과 연결')
    fits()
  }
  check(!find('#submission-destination'), '제출처 입력 제거')
  for (const [selector, value] of [['#submission-deadline', '2030-05-05T21:00'],
    ['#submission-owner', 'lead'], ['[data-condition-label]', '최종 보고서']]) {
    const field = find(selector)
    Object.getOwnPropertyDescriptor(Object.getPrototypeOf(field), 'value').set.call(field, value)
    field.dispatchEvent(new Event(field.tagName === 'SELECT' ? 'change' : 'input', { bubbles: true }))
    await until(() => field.value === value, selector)
  }
  button('다음: 마지막 점검').click()
  const comparison = await until(() => find('.submission-step .submission-source'), '원문 대조')
  comparison.focus()
  check(comparison.scrollHeight > comparison.clientHeight && document.activeElement === comparison &&
    comparison.getAttribute('aria-label') === '안내 원문', '긴 원문 키보드 접근')
  fits()
  status.can_edit = false
  status.plan = { source: '보고서 마감 안내', deadline: '2030-05-05T12:00:00Z', submitter_id: 'lead',
    destination: '학교 과제함', conditions: [
      { id: 'b', kind: 'team', label: '표지 확인' },
      { id: 'a', kind: 'file', label: '보고서', max_bytes: null },
    ] }
  status.checks = [{ id: 'b', issue: null }, { id: 'a', issue: 'review' }]
  render('me')
  await until(() => find('.submission-checks')?.innerText.includes('검토 승인'), '검토 안내')
  check(find('.submission-checks h3').innerText === '보고서', '확인 필요 항목 먼저 표시')
  check(find('.submission-details').innerText.includes('완료 마감') && find('.submission-details').innerText.includes('완료 담당자'), '완료 개요')
  check(!document.body.innerText.includes('제출'), '제출 용어 잔존 없음')
  check(!button('완료 조건 편집') && !find('#submission-note'), '팀원 권한')
  fits()
  parent.report('PASS', JSON.stringify({ width }))
}
run().catch(error => parent.report('FAIL', String(error)))
