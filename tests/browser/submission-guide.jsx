import { createRoot } from 'react-dom/client'
import { replaceSession } from '../../src/api/client'
import { SubmissionPage } from '../../src/submission/SubmissionPage'
import '../../src/styles.css'

const width = innerWidth
const root = createRoot(document.getElementById('root'))
const check = (ok, message) => { if (!ok) throw Error(message) }
const find = selector => document.querySelector(selector)
const button = text => [...document.querySelectorAll('button')].find(b => b.innerText.trim() === text)
async function until(read, why) {
  for (let i = 0; i < 100; i++) {
    const value = read()
    if (value) return value
    await new Promise(resolve => setTimeout(resolve, 15))
  }
  throw Error(why)
}
async function setValue(field, value) {
  const proto = field instanceof HTMLSelectElement ? HTMLSelectElement.prototype
    : field instanceof HTMLTextAreaElement ? HTMLTextAreaElement.prototype : HTMLInputElement.prototype
  Object.getOwnPropertyDescriptor(proto, 'value').set.call(field, value)
  field.dispatchEvent(new Event(field instanceof HTMLSelectElement ? 'change' : 'input', { bubbles: true }))
  await new Promise(resolve => setTimeout(resolve, 25))
  check(field.value === value, '입력 반영 ' + value)
}
function fits() {
  check(document.documentElement.scrollWidth <= width, '가로 넘침 ' + width)
}
replaceSession({ access_token: 'fixture' })
let status = { members: ['lead', 'me'], can_edit: true, plan: null, revision: 1, candidates: [], checks: [],
  ready: false, can_report: false, can_download: false, snapshot: 'snap-1', report: null }
let putBody = null, unavailable = false
window.fetch = async (url, init) => {
  const method = init?.method ?? 'GET'
  if (url.endsWith('/submission') && method === 'GET') return unavailable ? Response.json({}, { status: 503 }) : Response.json({ data: status })
  if (url.endsWith('/submission') && method === 'PUT') {
    putBody = JSON.parse(init.body)
    const { revision, ...plan } = putBody
    status = { ...status, revision: revision + 1, plan,
      checks: plan.conditions.map(item => ({ id: item.id, issue: null, token: 't', can_confirm: false,
        confirmed_by_me: false, confirmed_count: 0, required_count: 0 })) }
    return Response.json({ data: status })
  }
  throw Error('unexpected request ' + method + ' ' + url)
}
const render = memberId => root.render(<SubmissionPage project={{ id: 'p', leader_id: 'lead', tasks: [] }}
  memberId={memberId} reload={async () => {}} />)

async function run() {
  render('lead')
  const start = await until(() => button('완료 조건 설정'), '설정 시작')
  check(document.body.innerText.includes('완료 점검') && document.body.innerText.includes('마감 전에 확인할 항목과 결과물을 한눈에 점검해요.'), '완료 점검 안내')
  check(!document.body.innerText.includes('제출'), '제출 용어 제거')
  check(!find('#submission-source') && !find('details'), '원문 입력·접기 없음')
  fits()
  start.click()
  const label = await until(() => find('[data-condition-label]'), '항목 입력')
  check(find('.submission-condition legend').innerText === '항목 1', '첫 항목 기본 제공')
  check(!find('#submission-source') && !button('원문에서 조건 제안') && !button('다음: 낼 것과 담당'), '단계·원문 UI 제거')
  check(!find('details') && !document.body.innerText.includes('안내 원문'), '접기·원문 안내 제거')
  check(find('#submission-deadline') && find('#submission-owner') && find('#submission-backup'), '마감·담당자 입력')
  await setValue(find('#submission-deadline'), '2030-05-05T21:00')
  await setValue(find('#submission-owner'), 'lead')
  await setValue(label, '최종 보고서')
  await setValue(find('.submission-condition-head select'), 'file')
  const rule = await until(() => find('.submission-file-rule'), '파일 규격')
  await setValue(rule.querySelector('.submission-grid select'), 'pdf')
  await setValue(find('[data-condition-filename]'), '보고서.pdf')
  await setValue(find('.submission-size input'), '5')
  check(find('[data-condition-result]')?.offsetWidth, '결과 연결')
  fits()
  button('항목 추가').click()
  await until(() => document.querySelectorAll('.submission-condition').length === 2, '항목 추가')
  await setValue(document.querySelectorAll('.submission-condition')[1].querySelector('[data-condition-label]'), '표지 확인')
  check(!button('저장').disabled, '저장 버튼 활성')
  button('저장').click()
  await until(() => putBody, '저장 요청')
  check(putBody.source === '완료 점검' && putBody.source_verified === true && putBody.destination === '완료', '숨긴 필드 기본값')
  check(putBody.deadline === '2030-05-05T21:00:00+09:00' && putBody.submitter_id === 'lead' && putBody.revision === 1, '마감·담당자·리비전')
  check(putBody.conditions.length === 2 && putBody.conditions[0].kind === 'file' && putBody.conditions[0].label === '최종 보고서'
    && putBody.conditions[0].format === 'pdf' && putBody.conditions[0].filename === '보고서.pdf' && putBody.conditions[0].max_bytes === 5000000,
    '파일 조건 저장')
  check(putBody.conditions[1].kind === 'team' && putBody.conditions[1].label === '표지 확인', '팀 확인 조건 저장')
  check(Object.keys(putBody).sort().join(',') === 'backup_id,conditions,deadline,destination,revision,source,source_verified,submitter_id', '백엔드 스키마 필드만 전송')
  check(putBody.conditions.every(item => Object.keys(item).sort().join(',') === 'event_id,filename,format,id,kind,label,max_bytes,work_id'), '조건 스키마 필드')
  const summary = await until(() => find('.submission-summary'), '저장 후 개요')
  check(summary.innerText.includes('완료 마감') && summary.innerText.includes('완료 담당자')
    && summary.innerText.includes('진행 상태') && summary.innerText.includes('수동 완료 기록'), '요약 항목')
  check(summary.innerText.includes('2/2 확인 완료') && summary.innerText.includes('확인 필요'), '진행 상태')
  check(find('[role=progressbar]')?.ariaValueNow === '2' && !find('.submission-ready'), 'passed checks do not imply ready')
  check(button('조건 수정') && button('파일 ZIP 받기') && button('최종 완료 기록하기'), '주요 버튼 묶음')
  check(!document.body.innerText.includes('제출'), '제출 용어 잔존 없음')
  fits()
  button('조건 수정').click()
  await until(() => find('.submission-editor h2')?.innerText === '조건 수정', '조건 수정 열기')
  check([...document.querySelectorAll('[data-condition-label]')].map(input => input.value).join(',') === '최종 보고서,표지 확인', '기존 항목 유지')
  button('취소').click()
  await until(() => !find('.submission-editor'), '편집 닫기')

  status = { ...status, can_edit: false, plan: { source: '완료 점검', source_verified: true, deadline: '2030-05-05T12:00:00Z',
    destination: '완료', submitter_id: 'lead', backup_id: null, conditions: [
      { id: 'b', kind: 'team', label: '표지 확인', filename: null, format: null, max_bytes: null, work_id: null, event_id: null },
      { id: 'a', kind: 'file', label: '보고서', filename: null, format: null, max_bytes: null, work_id: null, event_id: null },
    ] }, checks: [
      { id: 'b', issue: null, token: 't', can_confirm: false, confirmed_by_me: false, confirmed_count: 0, required_count: 0 },
      { id: 'a', issue: 'review', token: 't', can_confirm: false, confirmed_by_me: false, confirmed_count: 0, required_count: 0 },
    ] }
  render('me')
  await until(() => find('.submission-checks')?.innerText.includes('검토 승인'), '검토 안내')
  check(find('.submission-checks h3').innerText === '보고서', '확인 필요 항목 먼저 표시')
  check(find('.submission-summary').innerText.includes('완료 마감') && find('.submission-summary').innerText.includes('완료 담당자')
    && find('.submission-summary').innerText.includes('1/2 확인 완료'), '완료 요약')
  check(!button('조건 수정') && !find('#submission-note'), '팀원 권한')
  check(!document.body.innerText.includes('제출'), '제출 용어 잔존 없음')
  fits()
  const progress = () => find('.submission-overview [role=progressbar]')
  check(progress()?.ariaValueNow === '1' && progress().ariaValueMax === '2', 'live progress')
  check(Math.abs(progress().firstElementChild.offsetWidth * 2 - progress().clientWidth) <= 1, 'progress width')
  const badges = () => [...document.querySelectorAll('.submission-checks .check-state')].map(b => b.innerText.trim())
  check(badges().join(',') === '확인 필요,확인 완료', 'explicit item labels')
  if (new URL(location.href).searchParams.has('capture')) return
  unavailable = true
  button('상태 새로고침').click()
  await until(() => find('.submission-summary')?.innerText.includes('최신 상태 확인 필요'), 'failed refresh')
  check(!progress() && !badges().includes('확인 완료'), 'no stale success')
  unavailable = false
  status = { ...status, ready: true, checks: status.checks.map(item => ({ ...item, issue: null })) }
  button('상태 새로고침').click()
  await until(() => progress()?.ariaValueNow === '2' && find('.submission-ready'), 'recovered')
  check(badges().join(',') === '확인 완료,확인 완료' && !button('최종 완료 기록하기'), 'team member cannot report')
  parent.report('PASS', JSON.stringify({ width, progress: true, recovery: true }))
}
run().catch(error => parent.report('FAIL', String(error)))
