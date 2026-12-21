import type { Offline, Person, Request, Work } from './api'
import type { Evidence } from './evidence'
import { contributionStory, portfolioText } from './evidence'
import {
  caseStudyMetrics, formatIssueDate, KIND_LABEL, offlineFromRow, padCount, peerReviewRows,
  portfolioChecklist, portfolioParagraphs, recordKind, recordStatus, workStateLabel,
} from './caseStudy'
import type { PeerReviewRow, RecordKind, Tone } from './caseStudy'

// Free text written on top of the live preview. Raw text is kept here and masked only when shown,
// so typing a trailing space or a multi-word line never collapses under the masking pass.
export type CardOverride = { title?: string; summary?: string }
export type PortfolioDraft = { source: string | null; action?: string; result?: string }
export type PortfolioEdits = {
  context: string
  dates: string
  author: string
  role: string
  draft?: PortfolioDraft
  titleOverride?: string
  cards: Record<string, CardOverride>
}
export type PortfolioSource = {
  projectName: string; projectRole?: string; description?: string; period?: string
  projectId?: string; memberId?: string; people?: Person[]; works?: Work[]; requests?: Request[]
  allEvidence?: Evidence[]; allOffline?: Offline[]
  chosen: Evidence[]
}
export type MetricItem = { key: string; label: string; count: number; lines: string[] }
export type DeliverableItem = { id: string; kind: RecordKind; kindLabel: string; title: string; file: boolean }
export type CorrectionNote = { who: string; status: string; quote: string }
export type ContributionItem = {
  id: string; idx: string; kind: RecordKind; kindLabel: string
  title: string; summary: string; fallbackSummary: string
  badge: string; tone: Tone; detail: string
  owner: string; reviewer: string; version: number; stateText: string
  tag: string; answerTag: string; answerText: string
  isOffline: boolean; confirmed: boolean
  linkline: string; correction?: CorrectionNote
  stats: { value: string; label: string; caption: string }[]
}
export type OfflineCardItem = {
  id: string; title: string; summary: string
  badge: string; tone: Tone; confirmed: boolean
  reviewer: string; version: number; topText: string
  correction?: CorrectionNote
}
export type VerificationStep = { no: string; label: string; detail: string }
export type PortfolioModel = {
  issued: string
  title: string
  periodText: string
  eyebrow: string
  lead: string[]
  authorName: string
  roleTokens: string[]
  people: { id: string; name: string; me: boolean }[]
  hasMeta: boolean
  background: string[]
  actionText: string
  resultItems: string[]
  suggestion: string
  changed: boolean
  metrics: {
    worksTotal: number; assigned: number; done: number; doing: number; planned: number
    deliverables: number; files: number; deliverableWorks: number; maxOfflineVersion: number
    reviews: number; reviewRequests: number; reviewApprovals: number; reviewChanges: number
    offlineOwned: number; offlineConfirmed: number; offlinePending: number; offlineCorrection: number
    confirmedNames: string[]
  }
  metricItems: MetricItem[]
  deliverables: DeliverableItem[]
  deliverableWorks: number
  fileCount: number
  contributions: ContributionItem[]
  offline: OfflineCardItem[]
  offlineCountText: string
  offlineEmptyText: string
  reviews: PeerReviewRow[]
  reviewCountText: string
  verification: {
    paragraph: string
    projectId: string
    issued: string
    steps: VerificationStep[]
  }
  chosenCount: number
}

export function buildPortfolioModel(source: PortfolioSource, edits: PortfolioEdits): PortfolioModel {
  const {
    projectName, period, projectId, memberId,
    people = [], works = [], requests = [], allEvidence = [], allOffline = [], chosen,
  } = source
  const { context, dates, author, role, draft, titleOverride, cards } = edits
  const sourceKey = JSON.stringify(chosen)
  const changed = Boolean(draft && draft.source !== sourceKey)
  const suggestion = contributionStory(chosen)
  const issued = formatIssueDate()
  const title = (titleOverride !== undefined ? portfolioText(titleOverride) : portfolioText(projectName)) || '프로젝트'
  const periodText = dates === period && period ? period : ''
  const authorName = portfolioText(author)
  const roleTokens = role.split(/[\n,·/|]+/).map(token => portfolioText(token)).filter(Boolean)
  const hasMeta = Boolean(periodText || people.length || authorName || roleTokens.length)
  const background = portfolioParagraphs(context)
  const actionText = changed ? suggestion : portfolioText(draft?.action ?? suggestion)
  const resultItems = changed ? [] : portfolioChecklist(draft?.result ?? '')
  const metrics = caseStudyMetrics({ works, evidence: allEvidence, offline: allOffline, people, memberId, chosen })

  const maskedName = (id: string) => {
    if (!id) return ''
    return portfolioText(people.find(person => person.id === id)?.name ?? '') || '팀원'
  }
  const ownerLabel = authorName || (memberId ? maskedName(memberId) : '') || '나'
  const cardTitle = (row: Evidence) => {
    const custom = cards[row.id]?.title
    if (custom !== undefined) return portfolioText(custom) || '기여 기록'
    return portfolioText(row.title) || '기여 기록'
  }
  const cardSummary = (row: Evidence, item?: Offline) => {
    const custom = cards[row.id]?.summary
    if (custom !== undefined) return portfolioText(custom)
    return item ? portfolioText(item.summary) : portfolioText(row.summary)
  }
  const correctionNote = (item: Offline): CorrectionNote | undefined => {
    const text = portfolioText(item.correction || '')
    if (item.status !== 'correction' || !text) return undefined
    return { who: `${maskedName(item.reviewer_id)} · 수정 요청`, status: '반영 후 재확인 요청', quote: text }
  }

  const offlineSub = (() => {
    if (!metrics.offlineOwned) return ['직접 기록한 오프라인 기여가 없습니다.']
    const parts: string[] = []
    let text = ''
    if (metrics.offlineConfirmed > 0) {
      parts.push(`${metrics.confirmedNames.join('·') || '팀원'} 확인 완료`)
      text += parts[parts.length - 1]
      if (metrics.offlineOwned > metrics.offlineConfirmed) text += ' · '
    }
    if (metrics.offlinePending > 0) {
      parts.push(`확인 대기 ${metrics.offlinePending}건`)
      text += parts[parts.length - 1]
      if (metrics.offlineCorrection > 0) text += ' · '
    }
    if (metrics.offlineCorrection > 0) {
      parts.push(`수정 요청 ${metrics.offlineCorrection}건`)
      text += parts[parts.length - 1]
    }
    return [text]
  })()

  const metricItems: MetricItem[] = [
    { key: 'assigned', label: '담당 할 일', count: metrics.assigned,
      lines: metrics.worksTotal
        ? [`전체 ${metrics.worksTotal}건 중 완료 ${metrics.done}`, `진행 중 ${metrics.doing} · 시작 전 ${metrics.planned}`]
        : ['담당한 할 일이 없습니다.'] },
    { key: 'deliverables', label: '제출 산출물', count: metrics.deliverableWorks,
      lines: metrics.deliverables || metrics.files
        ? [`결과물 등록 ${metrics.deliverables}건 · 파일 첨부 ${metrics.files}건`,
          ...(metrics.maxOfflineVersion > 1 ? [`버전 누적 v1→v${metrics.maxOfflineVersion}`] : [])]
        : ['아직 등록된 산출물이 없습니다.'] },
    { key: 'reviews', label: '동료 검토 이력', count: metrics.reviews,
      lines: metrics.reviews
        ? [`검토 요청 ${metrics.reviewRequests} · 승인 ${metrics.reviewApprovals}`,
          ...(metrics.reviewChanges > 0 ? [`수정 요청 ${metrics.reviewChanges}건`] : [])]
        : ['아직 동료 검토 기록이 없습니다.'] },
    { key: 'offline', label: '오프라인 기여', count: metrics.offlineOwned, lines: offlineSub },
  ]

  const deliverableRows = chosen.filter(row => ['result', 'file'].includes(recordKind(row)))
  const deliverables: DeliverableItem[] = deliverableRows.map(row => {
    const kind = recordKind(row)
    return { id: row.id, kind, kindLabel: KIND_LABEL[kind], title: cardTitle(row), file: kind === 'file' }
  })
  const selectedDeliverableWorks = new Set(deliverables.map(item => item.title)).size
  const fileCount = deliverables.filter(item => item.file).length

  const contributions: ContributionItem[] = chosen.map((row, index) => {
    const kind = recordKind(row)
    const item = offlineFromRow(row, allOffline)
    const status = recordStatus(row, item)
    const originalTitle = portfolioText(row.title) || '기여 기록'
    const recordTitle = cardTitle(row)
    const reviewer = item ? maskedName(item.reviewer_id) : ''
    // The work snapshot is matched on the original record title, not on an inline edit.
    const work = works.find(entry => portfolioText(entry.title) === originalTitle)
    const summary = cardSummary(row, item)
    const stateText = work ? workStateLabel(work.state) : ''
    const answerText = item
      ? item.status === 'confirmed' ? `${reviewer} 확인 완료 — 앱 밖에서 한 일을 팀원이 확인했습니다.`
        : item.status === 'correction' ? `${reviewer} 수정 요청 — 아래 수정 내용을 반영한 뒤 다시 확인을 요청할 수 있습니다.`
          : `${reviewer} 확인 대기 — 팀원이 내용을 확인하면 완료로 표시됩니다.`
      : status.detail
    const stats: ContributionItem['stats'] = [
      { value: KIND_LABEL[kind], label: '기록 구분', caption: '' },
      { value: status.badge, label: '현재 상태', caption: status.detail },
    ]
    if (item) stats.push({ value: `v${item.version}`, label: '기록 버전', caption: `확인 담당 ${reviewer}` })
    if (stateText && !item) stats.push({ value: stateText, label: '작업 상태', caption: recordTitle })
    return {
      id: row.id, idx: padCount(index + 1), kind, kindLabel: KIND_LABEL[kind],
      title: recordTitle, summary, fallbackSummary: status.detail,
      badge: status.badge, tone: status.tone, detail: status.detail,
      owner: ownerLabel, reviewer, version: item?.version ?? 0, stateText,
      tag: item ? '활동' : '기록', answerTag: '확인', answerText,
      isOffline: Boolean(item), confirmed: item?.status === 'confirmed',
      linkline: item && item.status === 'confirmed' ? `→ ${reviewer} 확인 완료 · 팀원 확인 기록으로 인증됨` : '',
      correction: item ? correctionNote(item) : undefined,
      stats,
    }
  })

  const offline: OfflineCardItem[] = chosen.flatMap(row => {
    const item = offlineFromRow(row, allOffline)
    if (!item || (memberId && item.owner_id !== memberId)) return []
    const status = recordStatus(row, item)
    const reviewer = maskedName(item.reviewer_id)
    const confirmed = item.status === 'confirmed'
    return [{
      id: row.id, title: cardTitle(row), summary: cardSummary(row, item),
      badge: confirmed ? `${reviewer} 확인 완료` : status.badge, tone: status.tone, confirmed,
      reviewer, version: item.version,
      topText: `v${item.version} · 확인 담당 ${reviewer}`,
      correction: correctionNote(item),
    }]
  })
  const offlineCountText = `${metrics.offlineOwned}건 · 팀원 확인 완료 ${metrics.offlineConfirmed}` +
    (metrics.offlinePending > 0 ? ` · 확인 대기 ${metrics.offlinePending}` : '')
  const offlineEmptyText = `선택한 오프라인·회의 기여가 없습니다.` +
    (metrics.offlineOwned > 0 ? ` 전체 ${metrics.offlineOwned}건 중 ${metrics.offlineConfirmed}건 팀원 확인 완료.` : '')

  const reviews = peerReviewRows({ chosen, allOffline, works, requests, people, memberId }).map(row => {
    const custom = cards[row.key]?.title
    return custom !== undefined ? { ...row, title: portfolioText(custom) || '기여 기록' } : row
  })
  const reviewCountText = `선택 기록 ${chosen.length}건 · 팀플링 원본 대조 가능`

  const verifiedOfflineText = metrics.offlineOwned
    ? metrics.offlineConfirmed > 0 ? `${metrics.confirmedNames.join('·') || '팀원'} 확인 완료` : `확인 대기 ${metrics.offlinePending}건`
    : '기록 없음'
  const verification = {
    paragraph: `이 문서는 팀플링 프로젝트 「${title}」에 기록된 할 일 ${metrics.worksTotal}건 · 자료 버전 · 동료 검토 · 승인 · 팀원 확인 이력에서 자동 생성되었습니다. 모든 수치와 이력은 프로젝트 화면의 원본 기록과 대조할 수 있습니다.`,
    projectId: projectId || '—',
    issued,
    steps: [
      { no: '01', label: '실제 작업 기록', detail: `할 일 ${metrics.worksTotal}건 · 결과물 ${metrics.deliverables}건 · 파일 ${metrics.files}건` },
      { no: '02', label: '동료 검토 · 승인', detail: `검토 요청 ${metrics.reviewRequests}건 · 승인 ${metrics.reviewApprovals}건 · 수정 요청 ${metrics.reviewChanges}건` },
      { no: '03', label: '팀원 확인', detail: verifiedOfflineText },
    ],
  }

  return {
    issued, title,
    periodText,
    eyebrow: periodText ? `${periodText} 프로젝트` : '팀 프로젝트 포트폴리오',
    lead: background, authorName, roleTokens,
    people: people.map(person => ({ id: person.id, name: maskedName(person.id), me: person.id === memberId })),
    hasMeta, background, actionText, resultItems, suggestion, changed,
    metrics: {
      worksTotal: metrics.worksTotal, assigned: metrics.assigned, done: metrics.done, doing: metrics.doing, planned: metrics.planned,
      deliverables: metrics.deliverables, files: metrics.files, deliverableWorks: metrics.deliverableWorks, maxOfflineVersion: metrics.maxOfflineVersion,
      reviews: metrics.reviews, reviewRequests: metrics.reviewRequests, reviewApprovals: metrics.reviewApprovals, reviewChanges: metrics.reviewChanges,
      offlineOwned: metrics.offlineOwned, offlineConfirmed: metrics.offlineConfirmed, offlinePending: metrics.offlinePending,
      offlineCorrection: metrics.offlineCorrection, confirmedNames: metrics.confirmedNames,
    },
    metricItems, deliverables, deliverableWorks: selectedDeliverableWorks, fileCount,
    contributions, offline, offlineCountText, offlineEmptyText,
    reviews, reviewCountText,
    verification, chosenCount: chosen.length,
  }
}

