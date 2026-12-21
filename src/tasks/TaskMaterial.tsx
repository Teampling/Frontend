import type { ReactNode, RefObject } from 'react'
import type { WorkEvent } from '../api/work'
import { SmartText } from '../shared/ui/SmartText'
import { attachmentAccept, attachmentHelp } from './taskAttachments'
import { orderedActivity, reviewUrl } from './taskReview'
import { ReviewFile } from './TaskReviewPanel'

export function currentResult(events: readonly WorkEvent[]) {
  const newest = orderedActivity(events).reverse()
  // Decisions and comments don't replace the request's material. A new result or upload does.
  const head = newest.find(event => ['attachment', 'result', 'request'].includes(event.kind))
  if (head?.kind === 'request') {
    const result = head.version == null ? undefined : newest.find(event => event.kind === 'result' && event.version === head.version)
    return { file: head.attachment_id ? head : undefined, result, version: head.version, link: reviewUrl(head.url ?? result?.url) }
  }
  const result = newest.find(event => event.kind === 'result')
  return { file: newest.find(event => event.kind === 'attachment'), result, version: result?.version, link: reviewUrl(result?.url) }
}

export function describeMaterial(events: readonly WorkEvent[] | undefined, waiting: boolean, request?: WorkEvent) {
  const activity = orderedActivity(events ?? [])
  const files = activity.filter(event => event.kind === 'attachment')
  const uploads = [...new Set(files.map(event => event.attachment_id))]
  const current = currentResult(events ?? [])
  const currentAttachment = waiting ? request?.attachment_id : current.file?.attachment_id
  const fileNumber = currentAttachment ? uploads.indexOf(currentAttachment) + 1 : undefined
  return { ...current, activity, files, uploads, latestUpload: files.at(-1), currentAttachment, fileNumber, waiting, loaded: Boolean(events) }
}
export type Material = ReturnType<typeof describeMaterial>

type MaterialProps = {
  id: string; projectId: string; taskId: string; active: boolean; material: Material; count: number
  collaborator: boolean; complete: boolean; showReview: () => void; children: ReactNode
}

export function TaskMaterial({ id, projectId, taskId, active, material, count, collaborator, complete, showReview, children }: MaterialProps) {
  const { file, result, version, link, fileNumber, loaded, waiting } = material
  return <>
    <section tabIndex={-1} id={id} className="tp-current-result" aria-label="현재 결과물">
      <div className="tp-section-heading"><h3>현재 결과물</h3>
        {fileNumber ? <small>{fileNumber}번째 업로드</small> : null}{version != null && <small>결과 v{version}</small>}
      </div>
      {waiting ? <button type="button" onClick={showReview}>검토에 연결된 결과 보기</button> : <>
        {active && file && <ReviewFile key={file.id} event={file} projectId={projectId} taskId={taskId} />}
        {link && <a href={link} target="_blank" rel="noopener noreferrer">결과 링크 열기 · {new URL(link).hostname} (새 탭)</a>}
        {result?.body && <p><SmartText text={result.body} /></p>}
        {loaded && !file && !result && !link && <p className="tp-muted">아직 등록된 파일이나 결과가 없어요.</p>}
      </>}
      {children}
      {!collaborator ? <p className="tp-muted">파일과 결과는 담당자와 작성자만 올릴 수 있어요.</p>
        : waiting ? <p className="tp-muted">검토가 끝나면 새 파일이나 결과를 올릴 수 있어요.</p>
          : complete && <p className="tp-muted">완료된 할 일에는 새 파일을 올릴 수 없어요.</p>}
    </section>
    {loaded && count > 1 && <p className="tp-muted">이전 파일과 결과는 개요 탭의 변경 기록에서 볼 수 있어요.</p>}
  </>
}

type UploadProps = {
  controls: {
    filePicker: RefObject<HTMLInputElement | null>; fileButton: RefObject<HTMLButtonElement | null>
    uploadCue: RefObject<HTMLParagraphElement | null>; linkField: RefObject<HTMLInputElement | null>
  }
  selection: { file?: File; error: string; selectFile: (file: File) => void; cancel: () => void }
  publication: { publishing: boolean; published: string; statusId: string; feedback: ReactNode; publish: () => void }
  busy: boolean; blocked: boolean; expanded: boolean; children: ReactNode
  openResult: () => void
}

export function TaskUpload({ controls, selection, publication, busy, blocked, expanded, children, openResult }: UploadProps) {
  const { filePicker, fileButton, uploadCue, linkField } = controls
  const { file: fileDraft, error: fileError, selectFile, cancel } = selection
  const { publishing, published, statusId, feedback, publish } = publication
  return <div className="tp-upload" aria-label="팀 파일 올리기">
    <div className="st-line">
      <button type="button" ref={fileButton} disabled={blocked} onClick={() => filePicker.current?.click()}>팀에 올릴 파일 선택</button>
      <button type="button" aria-expanded={expanded} disabled={busy} onClick={openResult}>결과 등록</button>
    </div>
    <input hidden type="file" ref={filePicker} accept={attachmentAccept} aria-label="팀에 올릴 이미지 또는 PDF 선택" onChange={e => {
      const file = e.target.files?.[0]
      e.target.value = ''
      if (file) selectFile(file)
    }} />
    <small>{attachmentHelp}. PPTX·HWPX는 PDF로 저장하거나 결과 링크를 사용하세요.</small>
    <small>파일을 올리면 팀에 바로 공개돼요. 선택만 한 파일은 공개되지 않아요.</small>
    {fileDraft && <div className="st-line">
      <p tabIndex={-1} ref={uploadCue}>{fileDraft.name} · 아직 팀에 공개되지 않았어요.</p>
      <button type="button" disabled={blocked} onClick={() => void publish()}>{publishing ? '올리는 중…' : '이 파일을 팀에 올리기'}</button>
      <button type="button" disabled={busy} onClick={() => { cancel(); fileButton.current?.focus() }}>파일 선택 취소</button>
    </div>}
    {feedback}
    {fileError && <><p role="alert" tabIndex={-1} ref={uploadCue}>{fileError}</p><button type="button" disabled={busy}
      onClick={() => { openResult(); requestAnimationFrame(() => linkField.current?.focus()) }}>결과 링크 입력</button></>}
    {published && <p role="status" tabIndex={-1} id={statusId}>{published}</p>}
    {children}
  </div>
}
