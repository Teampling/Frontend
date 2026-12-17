import type { WorkEvent } from '../api/work'

export const detailTabs = [
  { key: 'overview', label: '개요' }, { key: 'material', label: '파일·결과' },
  { key: 'review', label: '수정·검토' }, { key: 'comments', label: '댓글' },
] as const
export type DetailTab = typeof detailTabs[number]['key']

export function detailCounts(events: readonly WorkEvent[], issues: readonly { status?: string }[]) {
  const results = events.filter(event => event.kind === 'result')
  const uploads = new Set(events.filter(event => event.kind === 'attachment' && event.attachment_id).map(event => event.attachment_id))
  const requests = events.filter(event => event.kind === 'request')
  const links = new Set(requests.flatMap(event => event.url && !results.some(result => result.url === event.url) ? [event.url] : []))
  // The review badge counts only what still needs attention: unresolved
  // requests plus a review that is still waiting for a decision.
  const decisions = events.filter(event => ['request', 'approve', 'changes'].includes(event.kind))
    .sort((a, b) => a.created_at.localeCompare(b.created_at))
  const waiting = decisions.at(-1)?.kind === 'request' ? 1 : 0
  const open = issues.filter(issue => issue.status !== 'resolved').length
  return { material: uploads.size + results.length + links.size, review: open + waiting,
    comments: events.filter(event => event.kind === 'comment').length }
}

export const actionCopy = {
  publish: ['파일·결과 올리기', '팀원에게 보여줄 파일이나 결과를 먼저 올려 주세요.'],
  request: ['검토 요청하기', '올린 결과를 확인해 줄 팀원을 선택해 주세요.'],
  decide: ['승인 · 수정 요청', '요청에 연결된 결과를 열어 보고 결정해 주세요.'],
  revision: ['수정 파일 올리고 연결', '필수 수정 요청에 새 결과를 연결해야 다시 검토를 요청할 수 있어요.'],
  resolve: ['수정 결과 확인하기', '담당자가 연결한 수정본을 확인하고 해결 처리해 주세요.'],
  complete: ['완료로 바꾸기', '검토를 마친 할 일을 완료로 표시해 주세요.'],
} as const

type ActionInput = {
  ready: boolean; complete: boolean; collaborator: boolean; waiting: boolean; decide: boolean
  approved: boolean; remaining?: number; openRequired?: number; ownRequired: boolean
  canResolve: boolean; hasMaterial: boolean; hasReviewer: boolean
}

export function nextTaskAction(state: ActionInput): keyof typeof actionCopy | undefined {
  if (!state.ready || state.complete) return
  if (state.waiting && state.decide) return 'decide'
  if (state.canResolve) return 'resolve'
  if (!state.collaborator || state.waiting) return
  if (state.approved) return state.remaining === 0 ? 'complete' : undefined
  if (state.openRequired) return state.ownRequired ? 'revision' : undefined
  if (!state.hasMaterial) return 'publish'
  if (state.openRequired === 0 && state.hasReviewer) return 'request'
}
