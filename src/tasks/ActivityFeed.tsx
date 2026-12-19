import { useState } from 'react'
import { getAttachment, putChecklist, type CheckItem, type WorkEvent } from '../api/work'
import type { Project, Task } from '../data'
import { Avatar } from '../shared/ui/Avatar'
import { Icon } from '../shared/ui/Icon'
import { SmartText } from '../shared/ui/SmartText'
import { memberLabel } from './model'
import { orderedActivity } from './taskReview'
import { formatKoreanDate } from './taskDates'

type Context = { project: Project; task: Task }
type ChecklistProps = Context & {
  items: CheckItem[]; editable: boolean; blocked: boolean; error?: string; clearError: () => void
  mutate: (request: () => Promise<unknown>) => Promise<boolean>
}
const actions: Record<string, string> = {
  result: '결과를 등록했어요', approve: '결과를 승인했어요', changes: '수정을 요청했어요', attachment: '파일을 올렸어요',
  revision_resolved: '수정 요청을 해결했어요', revision_owner_transferred: '수정 요청 담당을 바꿨어요',
  handover: '할 일을 인계했어요', checklist: '체크리스트를 변경했어요', state: '상태를 바꿨어요', update: '할 일 정보를 수정했어요',
}
const stamp = (event: WorkEvent) => <time dateTime={event.created_at}>{formatKoreanDate(event.created_at, { time: true })}</time>

function PreviousAttachment({ event, projectId, workId, position }: { event: WorkEvent; projectId: string; workId: string; position: number }) {
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const { attachment_id, filename } = event
  async function download() {
    if (busy || !attachment_id) return
    setError('')
    setBusy(true)
    try {
      const file = await getAttachment(projectId, workId, attachment_id)
      const link = document.createElement('a')
      link.href = URL.createObjectURL(file)
      link.download = filename || '첨부파일'
      document.body.append(link)
      link.click()
      link.remove()
      window.setTimeout(() => URL.revokeObjectURL(link.href), 30000)
    } catch { setError('파일을 내려받지 못했어요. 다시 시도하세요.') }
    finally { setBusy(false) }
  }
  return <div className="tp-history-file">
    <button type="button" disabled={busy} onClick={() => void download()}>
      <Icon name="down" size={15} />
      {position}번째 업로드 · {filename || '첨부파일'} {busy ? '받는 중…' : '다운로드'}
    </button>
    {error && <span role="alert">{error}</span>}
  </div>
}

export function ActivityFeed({ project, events }: { project: Project; events: WorkEvent[] }) {
  const [limit, setLimit] = useState(1)
  const comments = orderedActivity(events).filter(event => event.kind === 'comment').reverse()
  if (!comments.length) return <p className="tp-muted">아직 댓글이 없어요.</p>
  return <>
    {comments.slice(0, limit).map(event => {
      const actor = project.member_records?.find(member => member.id === event.actor_id)
      return <article className="st-event" key={event.id}>
        <Avatar name={actor?.username ?? '?'} src={actor?.profile_url} />
        <div><header><b>{memberLabel(project, event.actor_id)}</b>{stamp(event)}</header>
          <p><SmartText text={event.body} /></p>
        </div>
      </article>
    })}
    {comments.length > limit && <button type="button" onClick={() => setLimit(limit + 12)}>이전 댓글 보기</button>}
  </>
}

export function Checklist({ project, task, items, editable, blocked, error, clearError, mutate }: ChecklistProps) {
  const [text, setText] = useState('')
  const [edit, setEdit] = useState<{ index: number; text: string; snapshot: string }>()
  const save = (next: CheckItem[]) => mutate(() => putChecklist(project.id, task.id, next, items))
  const stale = edit && edit.snapshot !== JSON.stringify(items)
  const busy = blocked || Boolean(edit)
  return <div className="st-checklist">
    {!items.length && <p className="tp-muted">아직 체크리스트 항목이 없어요.</p>}
    {(stale || error) && <p role="alert">{error || '체크리스트가 바뀌었어요. 최신 항목을 확인해 주세요.'}
      <button type="button" onClick={() => { if (stale) setEdit(undefined); clearError() }}>닫기</button></p>}
    {items.map((item, index) => editable && edit?.index === index && !stale
      ? <form key={item.id ?? index} className="tp-check-edit" onSubmit={async event => {
        event.preventDefault()
        const next = edit.text.trim()
        if (!next || blocked || next === item.text) return
        if (await save(items.map((row, i) => i === index ? { ...row, text: next } : row))) setEdit(undefined)
      }}>
        <input autoFocus maxLength={300} aria-label="항목 내용 수정" disabled={blocked} value={edit.text}
          onChange={event => setEdit({ ...edit, text: event.target.value })}
          onKeyDown={event => {
            if (event.key === 'Escape' && !event.nativeEvent.isComposing) {
              event.preventDefault(); event.stopPropagation(); setEdit(undefined)
            }
          }} />
        <small className="st-count">{edit.text.length}/300자</small>
        <button type="button" disabled={blocked} onClick={() => setEdit(undefined)}>취소</button>
        <button disabled={blocked || !edit.text.trim() || edit.text.trim() === item.text}>저장</button>
      </form>
      : <div key={item.id ?? index} className="st-check-row">
        <label><input type="checkbox" checked={item.done} disabled={!editable || busy}
          onChange={() => void save(items.map((row, i) => i === index ? { ...row, done: !row.done } : row))} />
          <span>{item.text}</span></label>
        {editable && <span className="st-check-actions">
          <button type="button" className="st-icon-button" disabled={busy} aria-label={item.text + ' 수정'} title="항목 이름 바꾸기"
            onClick={() => setEdit({ index, text: item.text, snapshot: JSON.stringify(items) })}><Icon name="edit" size={16} /></button>
          <button type="button" className="st-icon-button st-icon-danger" disabled={busy} aria-label={item.text + ' 삭제'} title="항목 삭제" onClick={() => {
            if (window.confirm(`‘${item.text}’ 체크리스트 항목을 삭제할까요?`)) void save(items.filter((_, i) => i !== index))
          }}><Icon name="close" size={16} /></button>
        </span>}
      </div>)}
    {editable && items.length < 100 && <form onSubmit={async e => {
      e.preventDefault()
      if (!busy && text.trim() && await save([...items, { text: text.trim(), done: false }])) setText('')
    }}>
      <input maxLength={300} aria-label="새 항목" placeholder="새 항목" value={text} disabled={busy} onChange={e => setText(e.target.value)} />
      {!!text.length && <small className="st-count">{text.length}/300자</small>}
      <button disabled={busy || !text.trim()}>항목 추가</button>
    </form>}
  </div>
}

function EventNote({ event }: { event: WorkEvent }) {
  return <div>
    {event.url && <div><SmartText text={event.url} /></div>}
    {event.body && <p><SmartText text={event.body} /></p>}
  </div>
}

export function ChangeHistory({ project, task, events, currentAttachment, materialsOnly }: Context & {
  events: WorkEvent[]; currentAttachment?: string | null; materialsOnly?: boolean
}) {
  const [limit, setLimit] = useState(12)
  const uploads = new Map<string, { id: string; position: number }>()
  let requestCount = 0
  const changes = orderedActivity(events).filter(event => event.kind !== 'comment').map(event => {
    if (event.kind === 'attachment' && event.attachment_id && !uploads.has(event.attachment_id)) {
      uploads.set(event.attachment_id, { id: event.id, position: uploads.size + 1 })
    }
    const label = event.kind !== 'request' ? actions[event.kind] ?? '할 일을 변경했어요'
      : `${event.reviewer_id ? memberLabel(project, event.reviewer_id) + '님에게 ' : ''}${++requestCount > 1 ? '다시 ' : ''}검토 요청`;
    return { event, label }
  }).filter(({ event }) => !materialsOnly || event.kind === 'attachment' || event.kind === 'result' ||
    (event.kind === 'request' && Boolean(event.url))).reverse()
  return <>
    {!changes.length && <p className="tp-muted">아직 변경 기록이 없어요.</p>}
    <ol className="tp-history">{changes.slice(0, limit).map(({ event, label }) => {
      const upload = event.attachment_id ? uploads.get(event.attachment_id) : undefined
      return <li key={event.id}>
        <div><b>{memberLabel(project, event.actor_id)}</b> · {label}{event.version != null && ` · 결과 v${event.version}`} {stamp(event)}</div>
        {event.kind === 'attachment' && event.filename && (!upload || upload.id !== event.id || event.attachment_id === currentAttachment) && <small>{event.filename}</small>}
        {upload?.id === event.id && event.attachment_id !== currentAttachment &&
          <PreviousAttachment event={event} projectId={project.id} workId={task.id} position={upload.position} />}
        {['attachment', 'result', 'request', 'changes', 'approve'].includes(event.kind) && (event.body || event.url) && <EventNote event={event} />}
      </li>
    })}</ol>
    {changes.length > limit && <button type="button" onClick={() => setLimit(limit + 12)}>이전 변경 더 보기</button>}
  </>
}
