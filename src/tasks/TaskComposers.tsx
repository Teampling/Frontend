import type { ReactNode, RefObject } from 'react'
import type { Project } from '../data'
import { memberLabel } from './model'
import type { Material } from './TaskMaterial'
import type { ReviewTarget } from './taskReview'

type ComposerProps = {
  id: string; busy: boolean; blocked: boolean; sending: boolean; feedback: ReactNode; onSend: () => void
}

export function CommentComposer({ id, busy, blocked, sending, feedback, onSend, comment, body, onEdit }: ComposerProps & {
  comment: RefObject<HTMLTextAreaElement | null>; body: string; onEdit: (body: string) => void
}) {
  return <form className="st-compose tp-comment-compose" onSubmit={e => { e.preventDefault(); onSend() }}>
    <textarea id={id} maxLength={4000} ref={comment} rows={2} disabled={busy} value={body}
      aria-label="댓글 내용" onChange={e => onEdit(e.target.value)}
      placeholder="댓글을 남겨도 검토 상태는 바뀌지 않아요." />
    <small className="st-count">{body.length}/4000자</small>
    {feedback}
    {sending && <small role="status">이전 댓글을 보내는 중이에요.</small>}
    <button className="st-primary" disabled={blocked || !body.trim()} type="submit">댓글 남기기</button>
  </form>
}

type ResultProps = ComposerProps & {
  kind: 'request' | 'result'; draft: { url: string; body: string }; linkField: RefObject<HTMLInputElement | null>
  onEdit: (fields: { url?: string; body?: string }) => void; children?: ReactNode
}

export function ResultComposer({ id, busy, blocked, sending, feedback, onSend, kind, draft, linkField, onEdit, children }: ResultProps) {
  return <form id={id} tabIndex={-1} className="st-compose tp-result-compose" onSubmit={e => { e.preventDefault(); onSend() }}>
    {children}
    <label>결과 링크<input ref={linkField} type="url" aria-label="결과 링크" placeholder="https://…"
      disabled={busy} value={draft.url} onChange={e => onEdit({ url: e.target.value })} /></label>
    <label>{kind === 'request' ? '검토 요청 내용' : '결과 설명'}<textarea maxLength={4000} rows={2}
      disabled={busy} value={draft.body} onChange={e => onEdit({ body: e.target.value })} />
      <small className="st-count">{draft.body.length}/4000자</small></label>
    {feedback}
    {sending && <small role="status">이전 내용을 보내는 중이에요.</small>}
    <button className="st-primary" disabled={blocked} type="submit">
      {kind === 'request' ? '검토 요청 보내기' : '결과 저장'}
    </button>
  </form>
}

type RequestProps = {
  project: Project; reviewers: readonly { id: string }[]; reviewer: string; onSelect: (reviewer: string) => void
  busy: boolean; issueError: string; openRequired?: number; retry: () => void; showIssues: () => void
  children: ReactNode
}

export function RequestFields({ project, reviewers, reviewer, onSelect, busy, issueError, openRequired, retry, showIssues, children }: RequestProps) {
  return <>
    <label>검토자<select required disabled={busy} value={reviewer} onChange={e => onSelect(e.target.value)}>
      <option value="">{reviewers.length ? '검토자 선택' : '검토할 다른 팀원이 없어요.'}</option>
      {reviewers.map(({ id }) => <option key={id} value={id}>{memberLabel(project, id)}</option>)}
    </select></label>
    {issueError ? <div>
      <p role="alert">필수 수정 요청 목록을 확인하지 못했어요. 목록을 다시 불러온 뒤 검토를 요청하세요.</p>
      <button type="button" disabled={busy} onClick={retry}>목록 다시 불러오기</button>
    </div> : openRequired == null ? <small>필수 수정 요청 상태를 확인해야 검토를 요청할 수 있어요.</small> : openRequired > 0 &&
      <button type="button" onClick={showIssues}>필수 수정 요청 {openRequired}개에 결과 연결하기</button>}
    {children}
  </>
}

type TargetProps = {
  material: Material; selectedTarget?: ReviewTarget; newestTarget?: ReviewTarget; targetStale: boolean
  blocked: boolean; hasFileDraft: boolean; showMaterial: () => void; onUseLatest: () => void
}

export function RequestTarget({ material, selectedTarget, newestTarget, targetStale, blocked, hasFileDraft, showMaterial, onUseLatest }: TargetProps) {
  const { activity, files, uploads, latestUpload, result } = material
  const selectedUpload = files.find(event => event.id === selectedTarget?.material.attachment_event_id)
  const selectedResult = activity.find(event => event.id === selectedTarget?.material.result_event_id)
  return <>
    {selectedUpload && <small>검토에 포함할 파일 · {uploads.indexOf(selectedUpload.attachment_id) + 1}번째 업로드 · {selectedUpload.filename ?? '업로드된 파일'}</small>}
    {selectedResult && <small>검토에 포함할 결과{selectedResult.version != null && ` · 결과 v${selectedResult.version}`}</small>}
    {targetStale && <div className="tp-request-target-change">
      <p role="alert">{selectedTarget ? '검토할 파일 또는 결과가 바뀌었어요.' : '검토 대상을 아직 확인하지 않았어요.'} 새 대상을 확인해야 요청을 보낼 수 있어요.</p>
      {latestUpload && <small>최신 파일 · {uploads.indexOf(latestUpload.attachment_id) + 1}번째 업로드 · {latestUpload.filename ?? '업로드된 파일'}</small>}
      {newestTarget?.material.result_event_id !== selectedTarget?.material.result_event_id && result?.version != null &&
        <small>최신 결과 · 결과 v{result.version}</small>}
      <button type="button" onClick={showMaterial}>최신 파일·결과 확인</button>
      {' '}<button type="button" disabled={blocked || !newestTarget} onClick={onUseLatest}>최신 결과로 바꾸기</button>
    </div>}
    {hasFileDraft && <small>선택만 한 파일은 검토 대상이 아니에요.</small>}
  </>
}
