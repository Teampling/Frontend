import type { Offline, Person, Request, Work } from './api'
import type { Evidence } from './evidence'
import { portfolioText } from './evidence'

// Activity labels come from the coordination snapshot's evidence list. The portfolio keeps
// every helper pure so the same numbers and status labels drive preview, print and tests.
export type RecordKind = 'result' | 'file' | 'review-request' | 'review-approve' | 'review-changes' | 'transfer' | 'work' | 'offline'
export type Tone = 'ok' | 'wait' | 'fix' | 'hold'

const ACTION_KINDS: Record<string, RecordKind> = {
  '결과물 등록': 'result', '작업 파일 첨부': 'file', '검토 요청': 'review-request',
  '검토 승인': 'review-approve', '수정 요청': 'review-changes',
  '담당 업무 인계': 'transfer', '담당 업무 인수': 'transfer', '작업 작성': 'work', '작업 담당': 'work',
}

export const KIND_LABEL: Record<RecordKind, string> = {
  result: '결과물', file: '파일', 'review-request': '검토', 'review-approve': '승인',
  'review-changes': '수정', transfer: '담당', work: '할 일', offline: '활동',
}

const WORK_STATE = { planned: '시작 전', doing: '진행 중', done: '완료' } as const

export function workStateLabel(state: Work['state'] | undefined) {
  return state ? WORK_STATE[state] : ''
}

export function recordKind(row: Evidence): RecordKind {
  if (row.id.startsWith('offline:')) return 'offline'
  const action = row.summary.split(' · ').find(part => ACTION_KINDS[part])
  return (action && ACTION_KINDS[action]) || 'work'
}

export function offlineFromRow(row: Evidence, offline: readonly Offline[] = []) {
  if (!row.id.startsWith('offline:')) return undefined
  const id = row.id.slice('offline:'.length).split(':')[0]
  return offline.find(item => item.id === id)
}

export function formatIssueDate(date = new Date()) {
  return `${date.getFullYear()}.${String(date.getMonth() + 1).padStart(2, '0')}.${String(date.getDate()).padStart(2, '0')}`
}

export function padCount(value: number) {
  return String(Math.max(0, value)).padStart(2, '0')
}

// The editor writes free text; each line is masked on its own so newlines survive as paragraphs.
export function portfolioParagraphs(text: string) {
  return text.split(/\r?\n/).map(line => portfolioText(line)).filter(Boolean)
}

export function portfolioChecklist(text: string) {
  return text.split(/\r?\n/)
    .map(line => portfolioText(line).replace(/^[-•*✓✔]\s*/, '').trim())
    .filter(Boolean)
}

function personName(people: readonly Person[], id: string | undefined, fallback = '팀원') {
  if (!id) return fallback
  return portfolioText(people.find(person => person.id === id)?.name ?? '') || fallback
}

export type CaseStudyMetrics = {
  worksTotal: number
  assigned: number; done: number; doing: number; planned: number
  deliverables: number; files: number; deliverableWorks: number
  reviewRequests: number; reviewApprovals: number; reviewChanges: number; reviews: number
  offlineOwned: number; offlineConfirmed: number; offlinePending: number; offlineCorrection: number
  offlineReviewed: number
  confirmedNames: string[]; maxOfflineVersion: number
}

export function caseStudyMetrics(input: {
  works?: readonly Work[]; evidence?: readonly Evidence[]; offline?: readonly Offline[]
  people?: readonly Person[]; memberId?: string; chosen: readonly Evidence[]
}): CaseStudyMetrics {
  const { works = [], evidence = [], offline = [], people = [], memberId = '', chosen } = input
  const myWorks = works.filter(work => work.assignee_ids?.includes(memberId))
  const assigned = works.length ? myWorks.length : chosen.filter(row => recordKind(row) === 'work').length
  const actionRows = evidence.length ? evidence : chosen.filter(row => !row.id.startsWith('offline:'))
  const actions = actionRows.flatMap(row => row.summary.split(' · '))
  const count = (label: string) => actions.filter(action => action === label).length
  const workKinds = actionRows.filter(row => ['result', 'file'].includes(recordKind(row)))
  const deliverableWorks = new Set(workKinds.map(row => portfolioText(row.title) || '기여 기록')).size
  const ownedOffline = offline.filter(item => item.owner_id === memberId)
  const chosenOffline = chosen.filter(row => row.id.startsWith('offline:'))
  const fallbackStatus = (prefix: string) => chosenOffline.filter(row => row.summary.startsWith(prefix)).length
  const offlineOwned = offline.length ? ownedOffline.length : chosenOffline.length
  const offlineConfirmed = offline.length ? ownedOffline.filter(item => item.status === 'confirmed').length : fallbackStatus('팀원 확인 완료')
  const offlinePending = offline.length ? ownedOffline.filter(item => item.status === 'pending').length : fallbackStatus('팀원 확인 대기')
  const offlineCorrection = offline.length ? ownedOffline.filter(item => item.status === 'correction').length : fallbackStatus('수정 요청')
  const confirmedNames = [...new Set(ownedOffline.filter(item => item.status === 'confirmed')
    .map(item => personName(people, item.reviewer_id)))].filter(Boolean)
  const versions = [
    ...ownedOffline.map(item => item.version || 1),
    ...chosenOffline.map(row => Number(row.id.split(':').at(-1)) || 1),
  ]
  const reviewRequests = count('검토 요청')
  const reviewApprovals = count('검토 승인')
  const reviewChanges = count('수정 요청')
  return {
    worksTotal: works.length || chosen.filter(row => recordKind(row) === 'work').length,
    assigned,
    done: myWorks.filter(work => work.state === 'done').length,
    doing: myWorks.filter(work => work.state === 'doing').length,
    planned: myWorks.filter(work => work.state === 'planned').length,
    deliverables: count('결과물 등록'), files: count('작업 파일 첨부'), deliverableWorks,
    reviewRequests, reviewApprovals, reviewChanges, reviews: reviewRequests + reviewApprovals + reviewChanges,
    offlineOwned, offlineConfirmed, offlinePending, offlineCorrection,
    offlineReviewed: offline.filter(item => item.reviewer_id === memberId && item.owner_id !== memberId).length,
    confirmedNames,
    maxOfflineVersion: versions.length ? Math.max(...versions) : 1,
  }
}

export function recordStatus(row: Evidence, offline?: Offline): { badge: string; tone: Tone; detail: string } {
  const kind = recordKind(row)
  if (kind === 'offline') {
    const status = offline?.status ?? (row.summary.startsWith('팀원 확인 완료') ? 'confirmed'
      : row.summary.startsWith('수정 요청') ? 'correction' : 'pending')
    if (status === 'confirmed') return { badge: '확인 완료', tone: 'ok', detail: '팀원 확인 완료' }
    if (status === 'correction') return { badge: '수정 요청', tone: 'fix', detail: '수정 요청 반영 필요' }
    return { badge: '확인 대기', tone: 'wait', detail: '팀원 확인 대기' }
  }
  switch (kind) {
    case 'result': return { badge: '완료', tone: 'ok', detail: '결과물 등록' }
    case 'file': return { badge: '완료', tone: 'ok', detail: '작업 파일 첨부' }
    case 'review-approve': return { badge: '승인', tone: 'ok', detail: '검토 승인' }
    case 'review-request': return { badge: '검토 요청', tone: 'wait', detail: '동료 검토 대기' }
    case 'review-changes': return { badge: '수정 요청', tone: 'fix', detail: '수정 요청 발송' }
    case 'transfer': return { badge: '담당 변경', tone: 'hold', detail: '담당 업무 변경' }
    default: return { badge: '할 일', tone: 'hold', detail: '활동 기록' }
  }
}

export type PeerReviewRow = {
  key: string; title: string; sub: string; relation: string; status: string; detail: string; tone: Tone
}

// The table only shows works the member chose to export; roles and names come from the real
// project snapshot so the relation column reflects who asked, reviewed or confirmed.
export function peerReviewRows(input: {
  chosen: readonly Evidence[]; allOffline?: readonly Offline[]; works?: readonly Work[]
  requests?: readonly Request[]; people?: readonly Person[]; memberId?: string
}): PeerReviewRow[] {
  const { chosen, allOffline = [], works = [], requests = [], people = [], memberId = '' } = input
  const myName = personName(people, memberId, '나')
  return chosen.map(row => {
    const kind = recordKind(row)
    const title = portfolioText(row.title) || '기여 기록'
    const offline = offlineFromRow(row, allOffline)
    const status = recordStatus(row, offline)
    const work = works.find(item => portfolioText(item.title) === title)
    let relation = '나'
    let sub = portfolioText(row.summary)
    let { badge, tone, detail } = status
    if (kind === 'offline') {
      const owner = offline ? personName(people, offline.owner_id) : myName
      const reviewer = offline ? personName(people, offline.reviewer_id) : '팀원'
      relation = `${owner} → ${reviewer}`
      if (offline) sub = portfolioText(offline.summary)
      detail = offline?.status === 'confirmed' ? `${reviewer} 확인 완료` : status.detail
    } else {
      if (kind === 'work' && work) {
        const assignees = [...new Set(work.assignee_ids.map(id => personName(people, id)))]
        if (assignees.length) relation = assignees.join('·')
        if (work.state in WORK_STATE) {
          badge = WORK_STATE[work.state]
          tone = work.state === 'done' ? 'ok' : work.state === 'doing' ? 'wait' : 'hold'
          detail = sub || WORK_STATE[work.state]
        }
      }
      const request = requests.find(item => item.work_id === work?.id && ['pending', 'accepted'].includes(item.status))
      if ((kind === 'review-approve' || kind === 'review-changes') && work) {
        const peers = [...new Set(work.assignee_ids.filter(id => id !== memberId).map(id => personName(people, id)))]
        if (peers.length) relation = `${myName} → ${peers.join('·')}`
      } else if (request) relation = `${personName(people, request.sender_id)} → ${personName(people, request.recipient_id)}`
    }
    return { key: row.id, title, sub, relation, status: badge, detail, tone }
  })
}
