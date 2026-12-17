import { useEffect, useEffectEvent, useId, useLayoutEffect, useRef, useState } from 'react'
import { flushSync } from 'react-dom'
import { apiErrorMessage, apiRequest, isAccessFailure } from '../api/client'
import { getActivity } from '../api/work'
import { useAuth } from '../app/AuthProvider'
import { coordinationApi } from '../coordination/api'
import type { Project, Task } from '../data'
import { expectedMaterial, orderedActivity } from '../tasks/taskReview'
import { observeVisibleRefresh } from '../submission/freshness'
import { teamDay } from '../tasks/taskDates'
import { defaultRows, modes, nextDeadline, progressText, publicLabel, selectedRows, shareCopyPreview, shareRows,
  type Mode, type Selection, type ShareProject, type ShareTask } from './shareMessage'
import './share.css'

export { defaultRows, nextDeadline, progressText, shareChanges, shareRows } from './shareMessage'

type ShareWork = Omit<Task, 'status' | 'due'> & { state: 'planned' | 'doing' | 'done'; end_date: string }
const workStatus = { planned: '할 일', doing: '진행 중', done: '완료' } as const
async function readShareTasks(projectId: string, signal: AbortSignal) {
  const tasks = new Map<string, Task>()
  for (let page = 1; ; page++) {
    const { items, total } = await apiRequest<{ items: ShareWork[]; total: number }>(
      `/project/${projectId}/work?page=${page}&size=100`, { signal, cache: 'no-store' })
    for (const work of items) tasks.set(work.id, { ...work, status: workStatus[work.state], due: teamDay(work.end_date) })
    if (tasks.size === total) return [...tasks.values()]
    if (items.length < 100 || tasks.size > total) throw new Error('할 일 목록이 바뀌었어요. 최신 목록을 다시 확인해 주세요.')
  }
}

async function readReviewIdentities(projectId: string, tasks: ShareTask[], signal: AbortSignal) {
  // Same-reviewer requests can append without modifying the work row. Older API responses may omit its timestamp.
  const review = tasks.filter(task => task.review_status === 'requested' ||
    (!task.updated_at && (task.review_status === 'changes' || task.review_status === 'approved')))
  for (let offset = 0; offset < review.length; offset += 8) {
    await Promise.all(review.slice(offset, offset + 8).map(async task => {
      const activity = await getActivity(projectId, encodeURIComponent(task.id), signal)
      const request = activity.review_request_id ? activity.events.find(event => event.id === activity.review_request_id)
        : task.review_status !== 'requested' ? orderedActivity(activity.events).reverse().find(event => event.kind === 'request') : undefined
      if (task.review_status === 'requested' && (!request || request.kind !== 'request' ||
        (request.reviewer_id != null && request.reviewer_id !== task.reviewer_id))) {
        throw new Error('검토 요청이 바뀌었어요. 최신 상태를 다시 확인해 주세요.')
      }
      task.reviewIdentity = JSON.stringify([request?.id, request?.version, expectedMaterial(activity.events)])
    }))
  }
}

class ShareProjectAccessFailure extends Error {
  constructor(cause: unknown) { super(apiErrorMessage(cause), { cause }) }
}

export async function readShare(source: Project, signal: AbortSignal): Promise<ShareProject> {
  const id = encodeURIComponent(source.id)
  async function readProject() {
    try {
      return await apiRequest<Pick<Project, 'name'>>(`/project/${id}`, { signal, cache: 'no-store' })
    } catch (cause) {
      if (isAccessFailure(cause)) throw new ShareProjectAccessFailure(cause)
      throw cause
    }
  }
  try {
    const [project, tasks, { people, dependencies }] = await Promise.all([
      readProject(), readShareTasks(id, signal), coordinationApi(source.id, '', 'GET', undefined, signal),
    ])
    await readReviewIdentities(id, tasks, signal)
    return { ...source, name: project.name, tasks, dependencies, member_records: people.map(({ id, name }) => ({ id, username: name })) }
  } catch (cause) {
    // A task can disappear after the list was read. Block this copy, but discard the composer
    // only if the project itself denies access (which may also have changed since the first read).
    if (!signal.aborted && isAccessFailure(cause)) await readProject()
    throw cause
  }
}

function toggle(list: string[], value: string) {
  return list.includes(value) ? list.filter(id => id !== value) : [...list, value]
}

function Composer({ source }: { source: Project }) {
  const [snapshot, setSnapshot] = useState<ShareProject>()
  const [selection, setSelection] = useState<Selection>({ mode: 'today', names: [], ids: [], includeProject: false })
  const [previewTime, setPreviewTime] = useState(() => new Date())
  const [changes, setChanges] = useState<string[]>([])
  const [status, setStatus] = useState('')
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  const [checking, setChecking] = useState(true)
  const [retry, setRetry] = useState(0)
  const preview = useRef<HTMLTextAreaElement>(null)
  const previewId = useId()
  const active = useRef<{ controller: AbortController; copy: boolean } | null>(null)
  const text = snapshot ? progressText(snapshot, previewTime, selection) : ''
  const editing = selection.draft != null
  useLayoutEffect(() => {
    const field = preview.current
    if (!field) return
    function fit() {
      if (!field) return
      field.style.height = 'auto'
      field.style.height = `${field.scrollHeight + 4}px`
    }
    fit()
    window.addEventListener('resize', fit)
    return () => window.removeEventListener('resize', fit)
  }, [text, snapshot])

  function accept(project: ShareProject, now: Date, diff: string[]) {
    setError('')
    setSnapshot(project)
    setSelection(previous => ({ ...previous, ids: snapshot ? previous.ids.filter(id => project.tasks.some(task => task.id === id))
      : defaultRows(shareRows(project, now, previous.mode), previous.mode) }))
    setPreviewTime(now)
    if (diff.length) {
      setStatus('')
      setChanges(previous => [...new Set([...previous, ...diff])])
    }
  }

  function failed(cause: unknown) {
    setStatus('')
    if (cause instanceof ShareProjectAccessFailure) {
      setSnapshot(undefined)
      setChanges([])
      setSelection({ mode: 'today', ids: [], names: [], includeProject: false })
    }
    setError(cause instanceof ShareProjectAccessFailure ? cause.message : apiErrorMessage(cause))
  }

  const acceptBackground = useEffectEvent((project: ShareProject) => {
    const now = new Date()
    const diff = snapshot ? shareCopyPreview(snapshot, project, previewTime, now, selection).changes : []
    accept(project, now, diff)
  })

  const refresh = useEffectEvent(() => {
    if (active.current) return
    const controller = new AbortController()
    active.current = { controller, copy: false }
    setChecking(true)
    void readShare(source, controller.signal).then(project => {
      if (!controller.signal.aborted) acceptBackground(project)
    }).catch(cause => {
      if (!controller.signal.aborted) failed(cause)
    }).finally(() => {
      if (active.current?.controller === controller) {
        active.current = null
        setChecking(false)
      }
    })
  })
  useEffect(() => {
    refresh()
    const stop = observeVisibleRefresh(refresh)
    return () => {
      stop()
      active.current?.controller.abort()
      active.current = null
    }
  }, [source.id, retry])

  async function copy() {
    if (active.current?.copy || !snapshot || !text.trim() || changes.length) return
    active.current?.controller.abort()
    const controller = new AbortController()
    active.current = { controller, copy: true }
    setChecking(false)
    setBusy(true)
    setStatus('')
    setError('')
    try {
      const project = await readShare(source, controller.signal)
      if (controller.signal.aborted) return
      const now = new Date()
      const checked = shareCopyPreview(snapshot, project, previewTime, now, selection)
      flushSync(() => accept(project, now, checked?.changes ?? []))
      if (!checked || checked.changes.length) return
      const copied = checked.text
      if (copied !== text) return
      if (!copied.trim() || preview.current?.value !== copied || !preview.current.closest('details.progress-share[open]')) return
      try {
        await navigator.clipboard.writeText(copied)
        if (!controller.signal.aborted && preview.current?.value === copied) setStatus('복사했어요. 단톡방에 붙여넣으세요.')
      } catch {
        if (!controller.signal.aborted && preview.current?.value === copied) {
          preview.current.select()
          setStatus('내용을 선택했어요. 직접 복사해 주세요.')
        }
      }
    } catch (cause) {
      if (!controller.signal.aborted) failed(cause)
    } finally {
      if (active.current?.controller === controller) {
        active.current = null
        setBusy(false)
      }
    }
  }

  function update(patch: Partial<Selection>) {
    setSelection(previous => ({ ...previous, ...patch }))
    setStatus('')
  }
  const rows = snapshot ? shareRows(snapshot, previewTime, selection.mode) : []
  const selected = selectedRows(rows, selection)
  const excluded = rows.filter(row => !selection.ids.includes(row.id))
  const next = nextDeadline(excluded)
  const recipients = new Set(selected.flatMap(row => row.recipients))
  const copyReason = changes.length ? '바뀐 내용을 먼저 확인해 주세요.'
    : !snapshot ? '최신 상태를 확인한 뒤에 복사할 수 있어요.'
    : !text.trim() ? '보낼 할 일을 고르거나 글을 직접 써 주세요.' : ''
  const rowControl = (row: typeof rows[number]) => {
    const checked = selection.ids.includes(row.id)
    const pinned = selection.pin === row.id
    return <div key={row.id} className="share-row">
      <label><input type="checkbox" checked={checked} onChange={() => update({ ids: toggle(selection.ids, row.id),
        pin: pinned ? undefined : selection.pin })} />
        <span>{row.line(selection.names)}{row.caution && <small>주의 · 대화 원문이나 연락처 등을 가렸어요.</small>}</span>
      </label>
      <button type="button" aria-pressed={pinned} aria-label={`${pinned ? '고정 해제' : '맨 위 고정'}: ${row.line(selection.names)}`} onClick={() => update({ pin: pinned ? undefined : row.id,
        ids: checked ? selection.ids : [...selection.ids, row.id] })}>{pinned ? '고정 해제' : '맨 위 고정'}</button>
    </div>
  }
  return <div className="share-compose">
    {snapshot && <>
      <fieldset disabled={busy || editing}>
        <legend className="share-legend">어떤 글을 보낼까요?</legend>
        <div className="share-flex">{(Object.keys(modes) as Mode[]).map(mode => <button type="button" key={mode}
          aria-pressed={selection.mode === mode} onClick={() => {
            if (selection.mode !== mode) update({ mode, pin: undefined, names: [],
              ids: defaultRows(shareRows(snapshot, previewTime, mode), mode) })
          }}>{modes[mode]}</button>)}</div>
        <p>{selection.mode === 'today' ? '오늘 마감과 검토·수정 요청이 있는 일을 골라요.' : '오늘 갱신된 완료 건과 내일까지 챙길 일을 골라요. 회의에서 정한 내용은 직접 적어 주세요.'}</p>
        <details><summary>프로젝트명과 받는 사람 이름 {selection.includeProject || selection.names.length ? '· 포함 항목 있음' : '· 기본 제외'}</summary>
          <label><input type="checkbox" checked={selection.includeProject} onChange={() => update({ includeProject: !selection.includeProject })} />
            프로젝트명 포함 · {publicLabel(snapshot.name, snapshot)}</label>
          {snapshot.member_records?.filter(person => recipients.has(person.id)).map(person => {
            const name = publicLabel(person.username)
            return <label key={person.id}><input type="checkbox" disabled={!name || name.includes('[비공개]')} title={!name || name.includes('[비공개]') ? '연락처처럼 보이는 이름은 공유 글에 넣을 수 없어요.' : undefined} checked={selection.names.includes(person.id)}
              onChange={() => update({ names: toggle(selection.names, person.id) })} /> {name}님 이름 포함</label>
          })}
        </details>
        {selected.length > 0 && <details open><summary>선택한 할 일 {selected.length}개 · 빼기 · 맨 위 고정</summary>{selected.map(rowControl)}</details>}
        {!selected.length && <p>{selection.mode === 'today' ? '공유할 요청이 없어요.' : '정리할 내용이 없어요.'} {next &&
          <button type="button" onClick={() => update({ ids: [next.id], pin: undefined })}>다음 마감 선택</button>}</p>}
        {!!excluded.length && <details><summary>빠진 할 일 {excluded.length}개 · 더 고르기</summary>{excluded.map(rowControl)}</details>}
      </fieldset>
      <p>자동으로 만든 글은 대화 원문을 빼고 연락처·링크의 흔한 패턴을 가려요. 모든 민감한 정보를 가릴 수는 없으니 보내기 전에 직접 확인해 주세요.</p>
      {(selected.some(row => row.caution) || selection.includeProject && publicLabel(snapshot.name, snapshot).includes('[비공개]')) &&
        <p className="share-alert">주의 · 대화 원문이나 연락처 등을 가린 줄이 있어요.</p>}
      {editing && <p>직접 고친 글은 유지돼요. 항목을 다시 고르려면 원래대로 돌리세요.</p>}
      <label className="share-preview-label" htmlFor={previewId}>보낼 글 미리보기 · 직접 수정 가능</label>
      <textarea rows={2} id={previewId} ref={preview} readOnly={busy} value={text}
        placeholder="할 일을 고르거나 직접 작성해 주세요." onChange={e => update({ draft: e.target.value.replace(/\r\n?/g, '\n') })} />
      {editing && publicLabel(text).split('[비공개]').length > text.split('[비공개]').length &&
        <p className="share-alert">주의 · 직접 쓴 연락처나 링크는 그대로 복사돼요.</p>}
      {!!changes.length && <aside className="share-alert" role="alert">
        <strong>바뀐 내용이 있어 복사하지 않았어요.</strong>
        {changes.map((line, index) => <p key={index}>{line}</p>)}
        {editing && <p>직접 고친 글에는 변경을 반영하지 않았어요. 위 문장을 수정하거나 원래대로 돌리세요.</p>}
        <button type="button" onClick={() => setChanges([])}>변경 내용 확인</button>
      </aside>}
    </>}
    {error && <p role="alert">최신 상태를 확인하지 못했어요. {error}</p>}
    <div className="share-flex">
      {error ? <button type="button" className="st-primary" disabled={busy || checking} onClick={() => setRetry(value => value + 1)}>최신 상태 다시 확인</button>
        : <><button type="button" className="st-primary" disabled={busy || !snapshot || !!changes.length || !text.trim()}
          aria-describedby={copyReason ? 'share-copy-reason' : undefined}
          onClick={() => void copy()}>{busy ? '복사 중' : '내용 복사'}</button>
          {copyReason && <small id="share-copy-reason">{copyReason}</small>}</>}
      {snapshot && editing && <button type="button" disabled={busy} onClick={() => update({ draft: undefined })}>원래대로</button>}
      <small role="status">{busy || checking ? '최신 상태 확인 중…' : status || (snapshot
        ? `마지막 확인 ${previewTime.toLocaleTimeString('ko-KR', { timeZone: 'Asia/Seoul', hour: '2-digit', minute: '2-digit' })} (한국 시간)` : '확인 기록 없음')}</small>
    </div>
  </div>
}

export function ProgressShare({ project }: { project: Project }) {
  const { member } = useAuth()
  const [open, setOpen] = useState(false)
  return <details className="progress-share" onToggle={e => setOpen(e.currentTarget.open)}>
    <summary>팀방에 보낼 글</summary>
    {open && member && <Composer key={`${project.id}/${member.id}`} source={project} />}
  </details>
}
