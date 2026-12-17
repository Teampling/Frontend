import { useCallback, useEffect, useRef, useState } from 'react'
import { getAttachment, type WorkEvent } from '../api/work'
import { NewIssueForm, type ChangeDraft, type ChangeFormProps } from '../revisions/RevisionForms'
import type { NewIssue } from '../revisions/api'
import { SmartText } from '../shared/ui/SmartText'
import { canApproveSource, reviewSource, type reviewSnapshot } from './taskReview'

type Snapshot = ReturnType<typeof reviewSnapshot>
type Props = {
  projectId: string; taskId: string; snapshot: Snapshot; feedback?: string
  phase: 'loading' | 'ready' | 'failed'; decide: boolean; blocked: boolean; decisionFailed: boolean
  requester: string; reviewer: string; collaborator: boolean; remaining?: number; fileNumber?: number
  form: Pick<ChangeFormProps, 'events' | 'owners' | 'head'>
  draft?: ChangeDraft; setDraft: (draft?: ChangeDraft) => void
  retry: () => void; showIssues: () => void; reply: () => void
  onDecision: (action: 'approve' | 'changes', requestId: string, reason: string, issue?: NewIssue) => Promise<boolean>
}

export function TaskReviewPanel({ projectId, taskId, snapshot, phase, decide, blocked, decisionFailed, feedback,
  requester, reviewer, collaborator, remaining, fileNumber, form, draft, setDraft, showIssues, reply, retry, onDecision }: Props) {
  const [confirmedFile, setConfirmedFile] = useState<string>()
  const [openedLink, setOpenedLink] = useState<string>()
  const [confirmedLink, setConfirmedLink] = useState<string>()
  const [revising, setRevising] = useState(false)
  const changesButton = useRef<HTMLButtonElement>(null)
  const request = snapshot?.request
  const target = JSON.stringify([request?.id, form?.head])
  const stale = draft?.target !== target
  const source = reviewSource(snapshot)
  const sourceKey = JSON.stringify([request?.id, source.attachment, source.link])
  const linkOpened = openedLink === sourceKey
  const linkConfirmed = confirmedLink === sourceKey
  const fileReady = confirmedFile === sourceKey
  const markFile = useCallback((value: boolean) => {
    setConfirmedFile(previous => value ? sourceKey : previous === sourceKey ? undefined : previous)
  }, [sourceKey])
  const approvalReady = remaining === 0 && canApproveSource(source, fileReady, linkConfirmed)
  const unavailable = blocked || decisionFailed || !request || phase !== 'ready'
  function openChanges(prefix = '') {
    const current = draft ?? { target, reason: '', tracking: false, required: true, page: '1', region: '',
      sourceId: form.events[0]?.id ?? '', ownerId: form.owners.length === 1 ? form.owners[0].id : '' }
    setDraft(prefix && !current.reason.includes(prefix) ? { ...current, reason: [prefix, current.reason].filter(Boolean).join('\n') } : current)
    setRevising(true)
  }
  function closeChanges() {
    setRevising(false)
    requestAnimationFrame(() => { if (document.activeElement === document.body) changesButton.current?.focus() })
  }
  function reportAccess() {
    setOpenedLink(undefined)
    setConfirmedLink(undefined)
    openChanges('결과 링크가 열리지 않아요. 접근 권한을 확인하고 열 수 있는 링크를 다시 보내 주세요.')
  }
  return <section className="tp-review" data-decide={decide} aria-label="현재 검토 요청">
    <div className="tp-review-heading">
      <h3>{decide ? '내가 검토할 결과' : '검토 중인 결과'}</h3>
      {request?.version != null && <small>결과 v{request.version}</small>}
    </div>
    {request && <div className="tp-role">{decide ? `${requester}님이 검토를 부탁했어요.` : collaborator
      ? `${reviewer}님이 검토 중이에요. 검토가 끝나면 결과를 바꿀 수 있어요.`
      : `${requester}님이 요청하고 ${reviewer}님이 검토 중이에요.`}
      {!decide && !collaborator && <button type="button" onClick={reply}>의견 남기기</button>}
    </div>}
    {request?.attachment_id && <p className="tp-review-target"><strong>{request.filename || '검토 첨부파일'}</strong>
      {fileNumber ? <small>{fileNumber}번째 업로드</small> : null}</p>}
    {feedback && <p role="alert">{feedback}</p>}
    {decisionFailed && <p role="alert">검토 결정을 저장하지 못했어요. 최신 요청을 확인해 주세요.
      {' '}<button type="button" disabled={blocked} onClick={retry}>활동 새로고침</button>
    </p>}
    {decide && (revising && request && draft ? <div className="rv-panel tp-change-form">
      {stale && <div><p role="alert">검토 요청 또는 결과가 바뀌었어요. 작성 중인 내용은 그대로 남겼어요.</p>
        <button type="button" disabled={unavailable} onClick={() => setDraft({ ...draft, target })}>최신 검토 요청에 사용</button>
        {' '}<button type="button" onClick={closeChanges}>초안 닫기</button></div>}
      <NewIssueForm {...form} requester={requester} pending={unavailable || stale}
        draft={draft} edit={patch => setDraft({ ...draft, ...patch })}
        close={closeChanges}
        save={async (text, issue) => {
          if (!await onDecision('changes', request.id, text, issue)) return false
          setDraft(undefined)
          return true
        }} />
    </div> : <div className="st-decide tp-review-actions" role="group" aria-label="검토 결정">
      {remaining == null ? <small role="status" className="tp-blocker">필수 수정 요청을 확인하기 전에는 승인할 수 없어요.</small> : remaining > 0 &&
        <button type="button" className="tp-blocker" onClick={showIssues}>수정 요청 {remaining}개 남음 · 확인하기</button>}
      <button type="button" ref={changesButton} disabled={unavailable} onClick={() => openChanges()}>{draft ? '수정 요청 초안 열기' : '수정 요청하기'}</button>
      <button type="button" className="st-primary" disabled={unavailable || !approvalReady} onClick={() => {
        if (request && approvalReady && !unavailable) void onDecision('approve', request.id, '')
      }}>{source.attachment ? '이 파일 승인' : '이 결과 승인'}</button>
    </div>)}
    <div className="tp-review-source" aria-busy={phase === 'loading'}>
      {phase === 'loading' && <p role="status">최종본을 불러오는 중이에요…</p>}
      {(phase === 'failed' || (phase === 'ready' && (!request || !source.available))) && <p role="alert">
        {phase === 'failed' ? '최신 검토 요청을 불러오지 못했어요.' : '현재 요청에 연결된 결과를 찾을 수 없어요.'}
        {' '}<button type="button" onClick={retry}>다시 불러오기</button>
      </p>}
      {request?.attachment_id && <>
        <ReviewFile key={sourceKey} event={request} projectId={projectId} taskId={taskId} onReady={markFile} />
      </>}
      {source.hasLink && <div className="tp-review-link">
        {source.link ? <a href={source.link} onClick={() => { setOpenedLink(sourceKey); setConfirmedLink(undefined) }} target="_blank" rel="noopener noreferrer">
          결과 링크 열기 <small>{new URL(source.link).hostname} · 새 탭</small></a> : <p role="alert">연결된 주소를 열 수 없어요.</p>}
        {decide && <>
          <small>외부 사이트는 팀플링이 접속 여부를 확인할 수 없어요.</small>
          {source.link && <label><input type="checkbox" checked={linkConfirmed} disabled={blocked || !linkOpened || revising}
            onChange={event => setConfirmedLink(event.target.checked ? sourceKey : undefined)} />직접 열어 내용을 확인했어요</label>}
          {!revising && <button type="button" disabled={unavailable} onClick={reportAccess}>열리지 않아요 · 접근 권한 요청</button>}
        </>}
      </div>}
      {source.text && <p><SmartText text={source.text} /></p>}
    </div>
    {request?.body && <p><strong>요청 내용</strong> <SmartText text={request.body} /></p>}
    {snapshot?.changes?.body && <div className="tp-prior-request"><h4>이전 수정 요청</h4><SmartText text={snapshot.changes.body} /></div>}
  </section>
}

export function ReviewFile({ event, projectId, taskId, onReady }: {
  event: WorkEvent; projectId: string; taskId: string; onReady?: (ready: boolean) => void
}) {
  const [url, setUrl] = useState('')
  const [failed, setFailed] = useState(false)
  const [attempt, setAttempt] = useState(0)
  const image = ['image/png', 'image/jpeg', 'image/webp'].includes(event.content_type ?? '')
  const filename = event.filename || '검토 첨부파일'
  const id = event.attachment_id
  const type = event.content_type
  useEffect(() => {
    if (!id) return
    let active = true
    let objectUrl = ''
    onReady?.(false)
    getAttachment(projectId, taskId, id).then(file => {
      if (!active) return
      if (!file.size || !type || file.type !== type || (!image && type !== 'application/pdf')) {
        setFailed(true)
        return
      }
      objectUrl = URL.createObjectURL(file)
      setUrl(objectUrl)
      if (!image) onReady?.(true)
    }).catch(() => { if (active) setFailed(true) })
    return () => {
      active = false
      if (objectUrl) URL.revokeObjectURL(objectUrl)
    }
  }, [projectId, taskId, id, type, image, attempt, onReady])

  if (failed) return <div role="alert">
    <p>{filename}을(를) 불러오지 못했어요. 계속 실패하면 올린 사람에게 파일을 다시 공유해 달라고 알려 주세요.</p>
    <button type="button" onClick={() => { setUrl(''); setFailed(false); setAttempt(n => n + 1) }}>파일 다시 불러오기</button>
  </div>
  if (!url) return <p role="status">{filename} 불러오는 중…</p>

  return <div className="tp-review-file">
    {image && <a href={url} target="_blank" rel="noopener noreferrer" aria-label={filename + ' 크게 보기 (새 탭)'}><img src={url} alt={filename} onLoad={() => onReady?.(true)} onError={() => {
      onReady?.(false)
      setFailed(true)
    }} /></a>}
    <a href={url} download={filename}>{filename} <small>{image ? '이미지 내려받기' : 'PDF 내려받기'}</small></a>
    {!image && <a href={url} target="_blank" rel="noopener noreferrer">PDF 열기 <small>새 탭</small></a>}
  </div>
}
