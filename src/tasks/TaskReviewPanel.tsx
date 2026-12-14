import { useEffect, useId, useRef, useState } from 'react'
import { getAttachment, type WorkEvent } from '../api/work'
import { SmartText } from '../shared/ui/SmartText'
import { canApproveSource, reviewSource, type reviewSnapshot } from './taskReview'
import { taskReviewCss } from './taskMobileStyles'

type Snapshot = ReturnType<typeof reviewSnapshot>
type Decision = 'approve' | 'changes'
type Props = {
  title: string; projectId: string; taskId: string; snapshot: Snapshot
  phase: 'loading' | 'ready' | 'failed'; decide: boolean; blocked: boolean; decisionFailed: boolean
  retry: () => void; onDecision: (action: Decision, requestId: string, reason: string) => Promise<void>
}

export function TaskReviewPanel({ title, projectId, taskId, snapshot, phase, decide, blocked, decisionFailed, retry, onDecision }: Props) {
  const [fileReady, setFileReady] = useState(false)
  const [linkOpened, setLinkOpened] = useState(false)
  const [linkConfirmed, setLinkConfirmed] = useState(false)
  const [revising, setRevising] = useState(false)
  const [reason, setReason] = useState('')
  const [keyboard, setKeyboard] = useState(false)
  const reasonInput = useRef<HTMLTextAreaElement>(null)
  const changesButton = useRef<HTMLButtonElement>(null)
  const reasonId = useId()
  const request = snapshot?.request
  const source = reviewSource(snapshot)
  const approvalReady = canApproveSource(source, fileReady, linkConfirmed)
  const unavailable = blocked || decisionFailed || !request

  useEffect(() => {
    const viewport = window.visualViewport
    if (!viewport || !decide) return
    const resize = () => setKeyboard(viewport.scale === 1 && window.innerHeight - viewport.height > 120)
    resize()
    viewport.addEventListener('resize', resize)
    return () => viewport.removeEventListener('resize', resize)
  }, [decide])

  useEffect(() => {
    if (revising) reasonInput.current?.focus()
  }, [revising])

  return <section className="tp-review" data-decide={decide} data-keyboard={keyboard} aria-label="현재 검토 요청">
    <style>{taskReviewCss}</style>
    <div className="tp-review-heading"><span>검토 대기</span>
      {request?.version != null && <small>v{request.version}</small>}
      <h2 title={title}>{title}</h2>
    </div>
    <div className="tp-review-source" aria-busy={phase === 'loading'}>
      {phase === 'loading' && <p role="status">검토할 결과를 불러오는 중…</p>}
      {(phase === 'failed' || (phase === 'ready' && (!request || !source.available))) && <p role="alert">
        {phase === 'failed' ? '최신 검토 요청을 불러오지 못했어요.' : '현재 요청에 연결된 결과를 찾을 수 없어요.'}
        {' '}<button type="button" onClick={retry}>다시 불러오기</button>
      </p>}
      {request?.attachment_id && <ReviewFile event={request} projectId={projectId} taskId={taskId} onReady={setFileReady} />}
      {source.link && <div className="tp-review-link">
        <a href={source.link} onClick={() => setLinkOpened(true)} target="_blank" rel="noopener noreferrer">결과 링크 열기 <small>{new URL(source.link).hostname} · 새 탭</small></a>
        {decide && <label><input type="checkbox" checked={linkConfirmed} disabled={blocked || !linkOpened}
          onChange={event => setLinkConfirmed(event.target.checked)} />외부 결과를 열어 확인했어요</label>}
      </div>}
      {source.hasLink && !source.link && <p role="alert">연결된 주소를 열 수 없어요. 요청자에게 새 결과 링크를 요청해 주세요.</p>}
      {source.text && <p><SmartText text={source.text} /></p>}
    </div>
    {request?.body && <p><strong>요청 내용</strong> <SmartText text={request.body} /></p>}
    {snapshot?.changes?.body && <p><strong>이전 보완 요청</strong> <SmartText text={snapshot.changes.body} /></p>}
    {decisionFailed && <p role="alert">검토 결정을 저장하지 못했어요. 최신 요청을 확인해 주세요.
      {' '}<button type="button" disabled={blocked} onClick={retry}>활동 새로고침</button>
    </p>}
    {decide && <>
      {revising && <form className="tp-review-reason" aria-labelledby={reasonId} onSubmit={event => {
        event.preventDefault()
        if (!unavailable && reason.trim()) void onDecision('changes', request.id, reason.trim())
      }}>
        <label><span id={reasonId}>보완할 내용</span><textarea ref={reasonInput} value={reason} rows={3} maxLength={4000}
          required disabled={blocked} onChange={event => setReason(event.target.value)} onKeyDown={event => {
            if (event.key !== 'Escape' || event.nativeEvent.isComposing) return
            event.stopPropagation()
            setRevising(false)
            requestAnimationFrame(() => changesButton.current?.focus())
          }} /></label>
        <button type="button" onClick={() => {
          setRevising(false)
          requestAnimationFrame(() => changesButton.current?.focus())
        }}>닫기</button>
        <button type="submit" className="st-primary" disabled={unavailable || !reason.trim()}>보완 요청 보내기</button>
      </form>}
      {!revising && <div className="st-decide tp-review-actions" role="group" aria-label="검토 결정">
        <button type="button" ref={changesButton} disabled={unavailable} onClick={() => setRevising(true)}>보완 요청</button>
        <button type="button" className="st-primary" disabled={unavailable || !approvalReady} onClick={() => {
          if (request && approvalReady) void onDecision('approve', request.id, '')
        }}>검토 완료 · 승인</button>
      </div>}
    </>}
  </section>
}

function ReviewFile({ event, projectId, taskId, onReady }: {
  event: WorkEvent; projectId: string; taskId: string; onReady: (ready: boolean) => void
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
    onReady(false)
    getAttachment(projectId, taskId, id).then(file => {
      if (!active) return
      if (!file.size || !type || file.type !== type || (!image && type !== 'application/pdf')) {
        setFailed(true)
        return
      }
      objectUrl = URL.createObjectURL(file)
      setUrl(objectUrl)
      if (!image) onReady(true)
    }).catch(() => { if (active) setFailed(true) })
    return () => {
      active = false
      if (objectUrl) URL.revokeObjectURL(objectUrl)
    }
  }, [projectId, taskId, id, type, image, attempt, onReady])

  if (failed) return <div role="alert">
    <p>{filename}을(를) 불러오지 못했어요. 계속 실패하면 요청자에게 파일을 다시 올려 달라고 알려 주세요.</p>
    <button type="button" onClick={() => { setUrl(''); setFailed(false); setAttempt(n => n + 1) }}>파일 다시 불러오기</button>
  </div>
  if (!url) return <p role="status">{filename} 불러오는 중…</p>

  return <div className="tp-review-file">
    {image && <img src={url} alt={filename} onLoad={() => onReady(true)} onError={() => {
      onReady(false)
      setFailed(true)
    }} />}
    <a href={url} download={filename}>{filename} <small>{image ? '이미지 내려받기' : 'PDF 내려받기'}</small></a>
    {!image && <a href={url} target="_blank" rel="noopener noreferrer">PDF 열기 <small>새 탭</small></a>}
  </div>
}
