import { useState } from 'react'
import { getAttachment, putChecklist, type Activity, type CheckItem, type WorkEvent } from '../api/work'
import type { Project, Task } from '../data'
import { Avatar } from '../shared/ui/Avatar'
import { Icon } from '../shared/ui/Icon'
import { SmartText } from '../shared/ui/SmartText'
import { memberLabel } from './model'
import { TaskThumbnail } from './TaskThumbnail'

type Props = {
  project: Project; task: Task; data: Activity; author: boolean; editable: boolean; blocked: boolean
  mutate: (request: () => Promise<unknown>) => Promise<boolean>
}
const actions: Record<string, string> = {
  comment: '댓글', result: '결과', request: '검토 요청', approve: '승인', changes: '보완 요청', attachment: '첨부',
  handover: '인계', checklist: '체크리스트', state: '상태 변경', update: '계획 수정',
}
const clock = new Intl.DateTimeFormat('ko-KR', { timeZone: 'Asia/Seoul', month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' })

function Attachment({ event, projectId, workId }: { event: WorkEvent; projectId: string; workId: string }) {
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const { attachment_id, filename, content_type } = event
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
  return <div className="st-file">
    {attachment_id && content_type?.startsWith('image/') && <TaskThumbnail projectId={projectId} workId={workId} attachmentId={attachment_id} alt={filename ?? ''} />}
    <button disabled={busy} onClick={() => void download()}>
      {content_type === 'application/pdf' ? <b>PDF</b> : <Icon name="clip" size={17} />}
      {filename || '첨부파일'} <small>{busy ? '받는 중…' : '다운로드'}</small>
    </button>
    {error && <span role="alert">{error}</span>}
  </div>
}

export function ActivityFeed({ project, task, data, editable, author, blocked, mutate }: Props) {
  const [text, setText] = useState('')
  const [limit, setLimit] = useState(12)
  const items = data.checklist
  const events = [...data.events].sort((a, b) => Date.parse(a.created_at) - Date.parse(b.created_at))
  // Keep the review context in the same chronology even when older comments are collapsed.
  const kinds = events.map(event => event.attachment_id ? 'attachment' : event.kind)
  const activeRequest = events.find(event => event.id === data.review_request_id)
  const context = activeRequest ? [events.indexOf(activeRequest), events.findIndex(event =>
    event.kind === 'result' && event.version != null && event.version === activeRequest.version)]
    : ['result', 'attachment', 'request', 'changes'].map(kind => kinds.lastIndexOf(kind))
  const visible = events.filter((_, i) => i >= events.length - limit || context.includes(i))
  const save = (next: CheckItem[]) => mutate(() => putChecklist(project.id, task.id, next))
  return <>
    {((editable && author) || items.length > 0) && <section className="st-checklist">
      <h3>체크리스트 <small>{items.filter(item => item.done).length} / {items.length}</small></h3>
      {items.map((item, index) => <div key={item.id ?? index}>
        <label><input type="checkbox" checked={item.done} disabled={!editable || blocked}
          onChange={() => void save(items.map((row, i) => i === index ? { ...row, done: !row.done } : row))} />{item.text}</label>
        {author && editable && <button disabled={blocked} aria-label={item.text + ' 삭제'} onClick={() => void save(items.filter((_, i) => i !== index))}>×</button>}
      </div>)}
      {author && editable && items.length < 100 && <form onSubmit={async e => {
        e.preventDefault()
        if (text.trim() && await save([...items, { text: text.trim(), done: false }])) setText('')
      }}>
        <input maxLength={300} aria-label="새 항목" placeholder="새 항목" value={text} disabled={blocked} onChange={e => setText(e.target.value)} />
        <button disabled={blocked || !text.trim()}>항목 추가</button>
      </form>}
    </section>}
    <div className="st-line"><h3>활동 <small>댓글 {events.filter(event => event.kind === 'comment').length}</small></h3>
      {visible.length < events.length && <button onClick={() => setLimit(limit + 12)}>이전 활동 보기</button>}
    </div>
    {visible.map(event => {
      const actor = project.member_records?.find(m => m.id === event.actor_id)
      return <article className="st-event" key={event.id}>
        <Avatar name={actor?.username ?? '?'} src={actor?.profile_url} />
        <div><header><b>{memberLabel(project, event.actor_id)}</b> {actions[event.kind] || '변경'}
          {event.version && <strong>v{event.version}</strong>}
          <time dateTime={event.created_at}>{clock.format(new Date(event.created_at))}</time>
        </header>
          {event.reviewer_id && <small>검토자 {memberLabel(project, event.reviewer_id)}</small>}
          {event.body && <p><SmartText text={event.body} /></p>}
          {event.url && <SmartText text={event.url} />}
          {event.attachment_id && <Attachment event={event} projectId={project.id} workId={task.id} />}
        </div>
      </article>
    })}
  </>
}