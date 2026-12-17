import { useEffect, useRef, useState } from 'react'
import { apiErrorMessage } from '../api/client'
import { getAttachment, type WorkEvent } from '../api/work'
import { TaskThumbnail } from '../tasks/TaskThumbnail'
import type { Issue } from './api'
import { eventLabel, safeRevisionUrl } from './revisionEvents'

type Context = { projectId: string; workId: string }
type FileProps = Context & { attachmentId: string; filename: string; page: number; label: string }

function PdfOriginal({ projectId, workId, attachmentId, filename, page, label }: FileProps) {
  const [url, setUrl] = useState<string>()
  const [pending, setPending] = useState(false)
  const [error, setError] = useState('')
  const generation = useRef(0)
  const blobUrl = useRef<string>(undefined)
  useEffect(() => () => {
    generation.current++
    if (blobUrl.current) URL.revokeObjectURL(blobUrl.current)
  }, [])

  async function load() {
    setPending(true)
    setError('')
    const request = ++generation.current
    try {
      const blob = await getAttachment(projectId, workId, attachmentId)
      if (request !== generation.current) return
      if (blob.type !== 'application/pdf') {
        setError('PDF 형식을 확인할 수 없어요.')
        return
      }
      blobUrl.current = URL.createObjectURL(blob)
      setUrl(blobUrl.current)
    } catch (error) {
      if (request === generation.current) setError(apiErrorMessage(error))
    } finally {
      if (request === generation.current) setPending(false)
    }
  }

  return <div className="rv-file">
    <span>{filename}</span>
    {url ? <div className="rv-actions">
      <a href={`${url}#page=${page}`} target="_blank" rel="noopener noreferrer">{label} {page}쪽 열기 (새 탭)</a>
      <a href={url} download={filename}>{label} PDF 다운로드</a>
    </div> : <button type="button" disabled={pending} onClick={() => void load()}>
      {pending ? 'PDF 불러오는 중…' : label + ' PDF 불러오기'}
    </button>}
    {error && <p role="alert">{error} <button type="button" disabled={pending} onClick={() => void load()}>PDF 다시 불러오기</button></p>}
  </div>
}

const previewTypes = new Set(['image/png', 'image/jpeg', 'image/webp'])

function linkHost(url: string) {
  try { return new URL(url).hostname } catch { return '링크' }
}

function Version({ projectId, workId, event, relatedResult, page, location, label }: Context & {
  event: WorkEvent; relatedResult?: WorkEvent; page: number; location: string; label: string
}) {
  const url = safeRevisionUrl(event.url)
  const resultUrl = safeRevisionUrl(relatedResult?.url)
  const attachmentId = event.attachment_id
  return <div className="rv-version">
    <strong>{label}{event.content_type === 'application/pdf' && ` · ${page}쪽`}</strong>
    <span>{location}</span>
    <small>{eventLabel(event)}</small>
    {relatedResult?.body && <p>{relatedResult.body}</p>}
    {event.body && event.body !== relatedResult?.body && <p>{event.body}</p>}
    {url && <a href={url} target="_blank" rel="noopener noreferrer" title={url}>{label} 링크 열기 (새 탭) · {linkHost(url)}</a>}
    {resultUrl && resultUrl !== url && <a href={resultUrl} target="_blank" rel="noopener noreferrer" title={resultUrl}>{label} 결과 링크 열기 (새 탭) · {linkHost(resultUrl)}</a>}
    {attachmentId && previewTypes.has(event.content_type ?? '') &&
      <TaskThumbnail projectId={projectId} workId={workId} attachmentId={attachmentId}
        className="rv-image" alt={label + ' · ' + (event.filename ?? '첨부 이미지')} />}
    {attachmentId && event.content_type === 'application/pdf' &&
      <PdfOriginal key={attachmentId} projectId={projectId} workId={workId} attachmentId={attachmentId}
        filename={event.filename || '원본.pdf'} page={page} label={label} />}
  </div>
}

export function RevisionComparison({ issue, relatedResult, ...context }: Context & {
  issue: Issue; relatedResult?: WorkEvent
}) {
  const [expanded, setExpanded] = useState(false)
  return <div className="rv-comparison">
    <button type="button" className="rv-secondary" aria-expanded={expanded} onClick={() => setExpanded(value => !value)}>
      {issue.response ? '이전 버전과 수정 버전 비교' : '이전 버전 보기'}</button>
    {expanded && <div className="rv-versions">
      <Version {...context} event={issue.source} relatedResult={relatedResult} label="이전 버전"
        page={issue.page} location={issue.region} />
      {issue.response && <Version {...context} event={issue.response} label="수정 버전"
        page={issue.response_page ?? issue.page} location={issue.changed_location ?? ''} />}
    </div>}
  </div>
}
