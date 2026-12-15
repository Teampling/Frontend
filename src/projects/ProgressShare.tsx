import { useEffect, useEffectEvent, useLayoutEffect, useRef, useState } from 'react'
import { flushSync } from 'react-dom'
import { apiErrorMessage, apiRequest, isAccessFailure } from '../api/client'
import { getActivity } from '../api/work'
import { useAuth } from '../app/AuthProvider'
import { coordinationApi } from '../coordination/api'
import type { Project, Task } from '../data'
import { expectedMaterial, orderedActivity } from '../tasks/taskReview'
import { observeVisibleRefresh } from '../submission/freshness'
import { teamDay } from '../tasks/taskDates'
import { defaultRows, modes, progressText, publicLabel, selectedRows, shareCopyPreview, shareRows,
  type Mode, type Selection, type ShareProject, type ShareTask } from './shareMessage'
import './share.css'

export { defaultRows, progressText, shareChanges, shareRows } from './shareMessage'

type ShareWork = Omit<Task, 'status' | 'due'> & { state: 'planned' | 'doing' | 'done'; end_date: string }
const workStatus = { planned: '할 일', doing: '진행 중', done: '완료' } as const
async function readShareTasks(projectId: string, signal: AbortSignal) {
  const tasks = new Map<string, Task>()
  for (let page = 1; ; page++) {
    const { items, total } = await apiRequest<{ items: ShareWork[]; total: number }>(
      `/project/${projectId}/work?page=${page}&size=100`, { signal, cache: 'no-store' })
    for (const work of items) tasks.set(work.id, { ...work, status: workStatus[work.state], due: teamDay(work.end_date) })
    if (tasks.size === total) return [...tasks.values()]
    if (items.length < 100 || tasks.size > total) throw new Error('할 일 목록이 바뀌었어요. 최신 목록을 다시 확인하세요.')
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
      if (task.review_status === 'requested' && !request) throw new Error('검토 요청이 바뀌었어요. 다시 확인하세요.')
      task.reviewIdentity = JSON.stringify([request?.id, request?.version, !task.updated_at && expectedMaterial(activity.events)])
    }))
  }
}

export async function readShare(source: Project, signal: AbortSignal): Promise<ShareProject> {
  const id = encodeURIComponent(source.id)
  const [project, tasks, { people, dependencies }] = await Promise.all([
    apiRequest<Pick<Project, 'name'>>(`/project/${id}`, { signal, cache: 'no-store' }),
    readShareTasks(id, signal), coordinationApi(source.id, '', 'GET', undefined, signal),
  ])
  await readReviewIdentities(id, tasks, signal)
  return { ...source, name: project.name, tasks, dependencies, member_records: people.map(({ id, name }) => ({ id, username: name })) }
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
  const preview = useRef<HTMLTextAreaElement>(null)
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
      : defaultRows(shareRows(project, now, previous.mode)) }))
    setPreviewTime(now)
    if (diff.length) {
      setStatus('')
      setChanges(previous => [...new Set([...previous, ...diff])])
    }
  }

  function failed(cause: unknown) {
    if (isAccessFailure(cause)) {
      setSnapshot(undefined)
      setChanges([])
      setStatus('')
      setSelection({ mode: 'today', ids: [], names: [], includeProject: false })
    }
    setError(apiErrorMessage(cause))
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
  }, [source.id])

  async function copy() {
    if (active.current?.copy || changes.length) return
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
      const checked = snapshot && shareCopyPreview(snapshot, project, previewTime, now, selection)
      flushSync(() => accept(project, now, checked?.changes ?? []))
      if (!checked || checked.changes.length) return
      const copied = checked.text
      if (copied !== text) return
      if (!copied.trim() || preview.current?.value !== copied) return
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
  const next = excluded.filter(row => !row.done).sort((a, b) => a.due.localeCompare(b.due))[0]
  const recipients = new Set(selected.flatMap(row => row.recipients))
  const rowControl = (row: typeof rows[number]) => {
    const checked = selection.ids.includes(row.id)
    const pinned = selection.pin === row.id
    return <div key={row.id} className="share-row">
      <label><input type="checkbox" checked={checked} onChange={() => update({ ids: toggle(selection.ids, row.id),
        pin: pinned ? undefined : selection.pin })} />
        <span>{row.line(selection.names)}{row.caution && <small>주의 · 대화 원문이나 연락처 등을 가렸어요.</small>}</span>
      </label>
      <button type="button" aria-pressed={pinned} onClick={() => update({ pin: pinned ? undefined : row.id,
        ids: checked ? selection.ids : [...selection.ids, row.id] })}>{pinned ? '고정 해제' : '맨 위 고정'}</button>
    </div>
  }
  return <div className="share-compose">
    {snapshot && <>
      <fieldset disabled={busy || editing}>
        <legend className="share-legend">보낼 내용 선택</legend>
        <div className="share-flex">{(Object.keys(modes) as Mode[]).map(mode => <button type="button" key={mode}
          aria-pressed={selection.mode === mode} onClick={() => update({ mode, pin: undefined, names: [],
            ids: defaultRows(shareRows(snapshot, previewTime, mode)) })}>{modes[mode]}</button>)}</div>
        <label><input type="checkbox" checked={selection.includeProject} onChange={() => update({ includeProject: !selection.includeProject })} />
          프로젝트명 포함 · {publicLabel(snapshot.name, snapshot)}</label>
        <div className="share-flex">{snapshot.member_records?.filter(person => recipients.has(person.id)).map(person =>
          <label key={person.id}><input type="checkbox" checked={selection.names.includes(person.id)}
            onChange={() => update({ names: toggle(selection.names, person.id) })} /> {publicLabel(person.username)}님 이름 포함</label>)}</div>
        <details><summary>선택한 할 일 {selected.length}개 · 빼기 및 순서 변경</summary>{selected.map(rowControl)}</details>
        {!selected.length && <p>공유할 요청이 없어요. {next && <button type="button" onClick={() => update({ ids: [next.id] })}>다음 마감 선택</button>}</p>}
        {!!excluded.length && <details><summary>빠진 할 일 {excluded.length}개 · 더 고르기</summary>{excluded.map(rowControl)}</details>}
      </fieldset>
      <p>이름은 확인한 사람만 포함해요. 개인 요청 원문은 넣지 않아요. 자동 전송되지 않으니 붙여넣기 전에 확인하세요.</p>
      {(selected.some(row => row.caution) || selection.includeProject && publicLabel(snapshot.name, snapshot).includes('[비공개]')) &&
        <p className="share-alert">주의 · 대화 원문이나 연락처 등을 가린 줄이 있어요.</p>}
      {editing && <p>직접 고친 글은 유지돼요. 항목을 다시 고르려면 원래대로 돌리세요.</p>}
      <textarea rows={2} aria-label="공유 내용 미리보기" ref={preview} readOnly={busy} value={text}
        placeholder="할 일을 고르거나 직접 작성하세요." onChange={e => update({ draft: e.target.value })} />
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
      <button type="button" className="st-primary" disabled={busy || (!snapshot && checking) || !!changes.length || (!error && !!snapshot && !text.trim())}
        onClick={() => void copy()}>{error ? '다시 시도' : '내용 복사'}</button>
      {snapshot && <button type="button" disabled={!editing || busy} onClick={() => update({ draft: undefined })}>원래대로</button>}
      <small role="status">{busy || checking ? '최신 상태 확인 중…' : status || (snapshot ? `마지막 확인 ${previewTime.toLocaleString('ko-KR')}` : '확인 기록 없음')}</small>
    </div>
  </div>
}

export function ProgressShare({ project }: { project: Project }) {
  const { member } = useAuth()
  const [open, setOpen] = useState(false)
  return <details className="progress-share" onToggle={e => setOpen(e.currentTarget.open)}>
    <summary>팀방에 보낼 글 · 단톡방용 진행 상황 복사</summary>
    {open && member && <Composer key={project.id + member.id} source={project} />}
  </details>
}
