// node tests/browser/workspace.mjs weekly
import { flushSync } from 'react-dom'
import { createRoot } from 'react-dom/client'
import { Landing } from '../../src/app/Landing'
import { TaskCalendar } from '../../src/tasks/TaskCalendar'
import { TaskCard } from '../../src/tasks/TaskCard'
import '../../src/tasks/taskCollection.css'
import '../../src/styles.css'

// Wednesday in Seoul, still Tuesday in UTC. The week crosses into January.
const now = Date.parse('2026-12-29T15:30:00Z')
window.Date = class extends Date {
  constructor(...args) { super(...(args.length ? args : [now])) }
  static now() { return now }
}
const root = createRoot(document.querySelector('#root'))
const width = innerWidth
const $ = selector => document.querySelector(selector)
const all = selector => [...document.querySelectorAll(selector)]
const button = name => all('.st-calendar button').find(el => (el.ariaLabel || el.textContent) === name)
const click = el => flushSync(() => el.click())
const check = (ok, why) => { if (!ok) throw Error(`${width}: ${why}`) }
const errors = []
window.addEventListener('error', e => errors.push(e.message))
window.addEventListener('unhandledrejection', e => errors.push(String(e.reason)))
window.fetch = url => { throw Error('unexpected request: ' + url) }
const project = { id: 'p', name: '디자인 전시', member_records: [{ id: 'me', username: '민지' }] }
const entry = (id, title, due, options) => ({ project, task: {
  id, work_number: id, title, due, status: '진행 중', assignee_ids: ['me'], ...options,
} })
const entries = [
  entry(1, '전시 장소 예약', '2026-12-28'),
  entry(2, '예산 확인', '2026-12-28', { status: '완료' }),
  entry(3, '포스터 인쇄 요청', '2026-12-30', { end_date: '2026-12-29T15:10:00Z' }),
  entry(4, '오프닝 행사 순서 확정', '2026-12-30', { all_day: true }),
  entry(5, '작가 인터뷰 녹음', '2027-01-01', { status: '할 일' }),
  entry(6, '운송 업체 선정', ''),
  entry(7, '다음 주 설치', '2027-01-04'),
]
const actions = []
function render(rows = entries, searching = false) {
  flushSync(() => root.render(<main style={{ padding: '0 var(--gutter)' }}>
    <section className="st-tasks">
      <TaskCalendar scope="weekly" entries={rows} searching={searching} renderTask={item =>
        <TaskCard key={item.task.id} entry={item} personal memberId="me" view="cal" moveLocked={false} pending={false}
          onTaskLink={e => { e.preventDefault(); actions.push(e.currentTarget.hash) }}
          onMove={status => actions.push(status)} />} />
    </section>
  </main>))
}
const days = () => all('.st-calendar h3 time')
const heading = day => $(`.st-calendar h3 time[datetime="${day}"]`)?.closest('h3')
async function verify() {
  render()
  click(button('주간'))
  await document.fonts.ready
  check($('.st-calendar').innerText.includes('포스터 인쇄 요청') && !$('.st-month'), 'week fixture loaded')
  if (new URLSearchParams(location.search).has('capture')) return
  check(days().map(el => el.dateTime).join() === '2026-12-27,2026-12-28,2026-12-29,2026-12-30,2026-12-31,2027-01-01,2027-01-02', 'seven dated headings, Sunday first')
  const today = heading('2026-12-30')
  check(today.querySelector('time[aria-current=date]') && today.textContent.includes('오늘') && today.textContent.includes('12월 30일 (수)'), 'Seoul today')
  check(today.textContent.includes('지연 1건') && today.textContent.includes('예정 1건'), 'timed overdue vs all-day')
  const past = heading('2026-12-28')
  check(past.textContent.includes('지연 1건') && past.textContent.includes('완료 1건'), 'finished tasks never overdue')
  check(heading('2027-01-01').textContent.includes('2027년 1월 1일 (금)'), 'new year label')
  click($('.st-calendar input[type=checkbox]'))
  check(!past.textContent.includes('완료') && !$('.st-calendar').innerText.includes('예산 확인'), 'filtered totals')
  click($('.st-calendar input[type=checkbox]'))
  const rect = el => el.getBoundingClientRect()
  const empty = heading('2026-12-29').closest('section')
  const emptyHeight = rect(empty).height
  check(empty.innerText.includes('마감 없음') && emptyHeight <= 40, 'compact empty day: ' + emptyHeight)
  check(rect($('.st-no-due')).top >= rect(days().at(-1)).bottom, 'undated tasks do not bury this week')
  check(getComputedStyle(today.querySelector('time')).color !== getComputedStyle(past.querySelector('time')).color, 'today stands out')
  check(getComputedStyle($('.st-row[data-lane="완료"] a')).color !== getComputedStyle($('.st-row a')).color, 'completed title is muted')
  for (const name of ['이전 주', '다음 주', '오늘', '월간', '주간']) {
    const hit = rect(button(name))
    check(hit.width >= 44 && hit.height >= 44, `${name} tap target: ${hit.width}x${hit.height} min ${getComputedStyle(button(name)).minWidth}`)
  }
  const first = $('.st-row')
  check(rect(first).height <= (width > 680 ? 72 : 120), 'compact row: ' + rect(first).height)
  check(width > 680 ? rect(past).right <= rect(first).left : rect(past).bottom <= rect(first).top, 'date rail stacks on phones')
  check(rect(today).bottom <= innerHeight, 'today visible in mixed week')
  const row = rect(first).height
  const fits = label => {
    check(document.documentElement.scrollWidth <= document.documentElement.clientWidth, label + ' page width')
    check(all('.st-calendar, .st-calendar section, .st-calendar article, .st-calendar .st-line').every(el =>
      el.scrollWidth <= el.clientWidth && el.scrollHeight <= el.clientHeight), label + ' nested overflow')
  }
  fits('agenda')
  check(rect(button('이전 주')).top === rect(button('다음 주')).top, 'arrows grouped on narrow screens')
  const select = first.querySelector('select')
  const hit = rect(select)
  check(document.elementFromPoint(hit.x + hit.width / 2, hit.y + hit.height / 2) === select, 'status action above row link')
  select.value = '완료'
  select.dispatchEvent(new Event('change', { bubbles: true }))
  click(first.querySelector('a'))
  check(actions.join() === '완료,#project/p/work/1', 'status and task link callbacks')
  click(button('다음 주'))
  check(heading('2027-01-04') && !heading('2026-12-30') && $('.st-calendar').innerText.includes('다음 주 설치'), 'next week')
  click(button('이전 주'))
  check(heading('2026-12-30'), 'previous week')
  click(button('월간'))
  const selected = $('.st-month [aria-current=date][aria-pressed=true]')
  check(selected.ariaLabel.startsWith('12월 30일'), 'selected day preserved')
  check(selected.ariaLabel.includes('미완료 2건, 지연 1건, 완료 0건') && selected.querySelector('b[data-late=true]'),
    'month should flag only the elapsed timed deadline today')
  check(selected.querySelector('b[data-late=true]').textContent === '!1건' && selected.querySelector('b[data-late=false]')?.textContent === '1건',
    'month badge must not mark the all-day task as late')
  check($('.st-month [aria-label^="12월 28일,"]').ariaLabel.includes('미완료 1건, 지연 1건, 완료 1건'), 'month excludes completed work from overdue')
  click(button('다음 달'))
  check($('.st-month [aria-pressed=true]').ariaLabel.startsWith('1월 1일'), 'next month')
  click($('.st-month [aria-label^="1월 4일,"]'))
  check($('.st-calendar').innerText.includes('다음 주 설치'), 'select a day')
  click(button('이전 달'))
  check($('.st-month [aria-pressed=true]').ariaLabel.startsWith('12월 31일'), 'previous month')
  click(button('오늘'))
  click(button('주간'))
  check(heading('2026-12-30'), 'today')
  render([entries[6], entries[1], entries[5]], true)
  check(days().map(el => el.dateTime).join() === '2026-12-28,2027-01-04' && $('.st-no-due'), 'search spans weeks, without empty days')
  render([entries[1]], true)
  click($('.st-calendar input[type=checkbox]'))
  check(!days().length && $('.st-calendar').innerText.includes('완료된 할 일만'), 'explain results hidden by completion filter')
  click($('.st-calendar input[type=checkbox]'))
  check(days().length === 1 && $('.st-calendar').innerText.includes('예산 확인'), 'restore completed search match')
  render([entry(8, '수정'.repeat(45), '2026-12-30', { review_status: 'requested' })])
  fits('long title and review hint')
  render([entry(9, '현장 운영', '2026-12-30', { assignee_ids: ['me', 'a', 'b', 'c'] })])
  fits('multiple assignees')
  const names = $('.st-assignees > span:last-child')
  check(names.clientWidth > 0 && names.clientWidth >= names.scrollWidth, 'readable owner and participant count')

  flushSync(() => root.render(<Landing onSignup={() => {}} />))
  click(all('#landing-preview .project-links button').find(el => el.textContent === '달력'))
  click(button('주간'))
  await document.fonts.ready
  fits('landing preview')
  const preview = all('.st-calendar .preview-open').find(el => el.textContent === '전시 포스터 디자인')
  check(preview && days().length === 7, 'landing calendar')
  click(preview)
  check($('.preview-body dialog[open]')?.innerText.includes(preview.textContent), 'landing task dialog')
  check(!errors.length, errors.join())
  parent.report('PASS', JSON.stringify({ width, days: days().length, emptyHeight, row }))
}
verify().catch(e => parent.report('FAIL', String(e.stack || e)))
