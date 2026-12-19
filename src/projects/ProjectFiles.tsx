import { useCallback, useEffect, useMemo, useState } from 'react'
import { apiBlob, apiErrorMessage, apiRequest } from '../api/client'
import { useResource } from '../app/useResource'
import type { Project } from '../data'
import { projectUrl } from '../shared/navigation'
import { formatDateTimeLabel } from '../shared/dates'
import { Empty, Heading } from '../shared/ui/Content'
import { submissionApi, type Status } from '../submission/api'
import { observeVisibleRefresh } from '../submission/freshness'
import { TaskThumbnail } from '../tasks/TaskThumbnail'
import './project-files.css'

type Review = 'unreviewed' | 'requested' | 'approved' | 'changes' | 'invalidated'
type Artifact = {
  work_id: string; attachment_id: string; filename: string; content_type: string
  size_bytes: number; version: number | null; created_at: string; approved: boolean; latest: boolean
  work_title?: string; event_id?: string; upload_ordinal?: number; review_status?: Review
}
type Filter = 'all' | 'submission' | 'requested' | 'approved' | 'changes'
type Pin = 'ready' | 'needs-check'

const filters: Record<Filter, string> = {
  all: '전체', submission: '완료할 파일', requested: '검토 중', approved: '승인됨', changes: '수정 요청',
}
const normalize = (value: string) => value.normalize().toLowerCase()
const pinKey = (workId: string, eventId: string) => `${workId}/${eventId}`

export function submissionPins(status?: Pick<Status, 'plan' | 'checks'>) {
  const checks = new Map(status?.checks.map(check => [check.id, check.issue]))
  const pins = new Map<string, Pin>()
  for (const condition of status?.plan?.conditions ?? []) {
    if (condition.kind !== 'file' || !condition.work_id || !condition.event_id) continue
    const key = pinKey(condition.work_id, condition.event_id)
    const passes = checks.get(condition.id) === null
    pins.set(key, passes && pins.get(key) !== 'needs-check' ? 'ready' : 'needs-check')
  }
  return pins
}

function pinFor(file: Artifact, pins?: ReadonlyMap<string, Pin>): Pin | undefined {
  const pin = file.event_id && pins?.get(pinKey(file.work_id, file.event_id))
  if (!pin) return undefined
  // The list and plan are read separately. A newer list can already show that the pin is stale.
  return pin === 'ready' && file.latest && file.approved ? 'ready' : 'needs-check'
}

function reviewFor(file: Artifact): Review {
  return file.review_status ?? (file.approved ? 'approved' : 'unreviewed')
}

export function fileGroups(files: Artifact[], query: string, { filter = 'all', pins, taskTitles }: {
  filter?: Filter; pins?: ReadonlyMap<string, Pin>; taskTitles?: ReadonlyMap<string, string>
} = {}) {
  const groups = new Map<string, Artifact[]>()
  const search = normalize(query.trim())
  for (const file of files) {
    const title = file.work_title ?? taskTitles?.get(file.work_id) ?? ''
    if (!normalize(file.filename).includes(search) && !normalize(title).includes(search)) continue
    const matchesFilter = filter === 'all' || (filter === 'submission' ? pinFor(file, pins) === 'ready' : reviewFor(file) === filter)
    if (!matchesFilter) continue
    const group = groups.get(file.work_id)
    if (group) group.push(file)
    else groups.set(file.work_id, [file])
  }
  // Preserve the server's full-precision order between works of equal priority.
  return [...groups.values()]
    .map(group => group.sort((a, b) => Number(b.latest) - Number(a.latest)
      || (b.upload_ordinal ?? 0) - (a.upload_ordinal ?? 0)))
    .sort(([a], [b]) => Number(b.approved) - Number(a.approved) || Number(b.latest) - Number(a.latest))
}

export function FileRow({ projectId, file, pin }: { projectId: string; file: Artifact; pin?: Pin }) {
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  const ordinal = file.upload_ordinal == null ? '' : `${file.upload_ordinal}번째 업로드`
  const review = {
    unreviewed: file.latest ? '검토 전' : '이전 파일', requested: '검토 중',
    approved: '승인됨', changes: '수정 요청', invalidated: '다시 검토 필요',
  }[reviewFor(file)]
  const downloadLabel = `${file.filename}${ordinal ? ` (${ordinal})` : ''} 다운로드`
  async function download() {
    setBusy(true)
    setError('')
    try {
      const blob = await apiBlob(`/project/${projectId}/work/${file.work_id}/attachments/${file.attachment_id}`)
      const link = document.createElement('a')
      link.href = URL.createObjectURL(blob)
      link.download = file.filename
      link.click()
      setTimeout(() => URL.revokeObjectURL(link.href), 30000)
    } catch (failure) { setError(apiErrorMessage(failure)) }
    finally { setBusy(false) }
  }
  return <div className="resource-file">
    {file.content_type.startsWith('image/') && <TaskThumbnail projectId={projectId} workId={file.work_id} attachmentId={file.attachment_id} />}
    <div><strong>{file.filename}</strong>
      <div className="resource-file-labels">
        {ordinal && <span>{ordinal}</span>}
        <span data-review={reviewFor(file)}>{review}</span>
        {pin && <span data-pin={pin}>{pin === 'ready' ? '완료할 파일' : '완료 파일 다시 확인 필요'}</span>}
      </div>
      <small>{file.version != null && `결과 설명 ${file.version}번째 수정본 · `}
        {Math.ceil(file.size_bytes / 1024).toLocaleString('ko-KR')} KB · <time dateTime={file.created_at}>{formatDateTimeLabel(file.created_at)}</time>
      </small>{error && <span role="alert">{error} <button type="button" onClick={() => void download()}>다운로드 다시 시도</button></span>}</div>
    <button type="button" disabled={busy} aria-label={busy ? `${file.filename} 받는 중` : downloadLabel} onClick={() => void download()}>{busy ? '받는 중' : '다운로드'}</button>
  </div>
}

export function ProjectFiles({ project }: { project: Project }) {
  const [query, setQuery] = useState('')
  const [filter, setFilter] = useState<Filter>('all')
  const load = useCallback(async (_publish: (partial: Artifact[]) => void, signal: AbortSignal) => {
    const files = new Map<string, Artifact>()
    for (let page = 1; ; page++) {
      const rows = await apiRequest<Artifact[]>(`/project/${project.id}/work-files?page=${page}&size=100`, { signal, cache: 'no-store' })
      const before = files.size
      for (const row of rows) files.set(row.attachment_id, row)
      if (rows.length < 100 || before === files.size) return [...files.values()]
    }
  }, [project.id])
  const loadSubmission = useCallback((_publish: (partial: Status) => void, signal: AbortSignal) =>
    submissionApi(project.id).read(signal), [project.id])
  const { data, loading, error, refresh, reconcile } = useResource(project.id, load)
  const { data: plan, loading: planLoading, error: planError, refresh: refreshPlan, reconcile: reconcilePlan } =
    useResource(project.id, loadSubmission)
  useEffect(() => observeVisibleRefresh(() => { reconcile(); reconcilePlan() }), [reconcile, reconcilePlan])
  // A background read must not unmount a focused, unchanged download. Drop pins on a failed read.
  const pins = useMemo(() => submissionPins(planError ? undefined : plan), [plan, planError])
  const taskTitles = new Map(project.tasks.map(task => [task.id, task.title]))
  const groups = fileGroups(data ?? [], query, { filter, pins, taskTitles })
  const submissionPending = filter === 'submission' && planLoading && !plan
  const shownCount = groups.reduce((count, group) => count + group.length, 0)
  const filtered = Boolean(query.trim() || filter !== 'all')
  function resetFilters() { setQuery(''); setFilter('all') }
  return <section className="project-files"><Heading title="할 일에 첨부된 자료">
    <a href={projectUrl(project, 'submission')}>완료 점검 →</a>
  </Heading>
    <div className="project-file-filters">
      <label>검색<input type="search" placeholder="파일명 또는 할 일 제목" value={query} onChange={e => setQuery(e.target.value)} /></label>
      <label>파일 상태<select value={filter} onChange={e => setFilter(e.target.value as Filter)}>
        {Object.entries(filters).map(([value, label]) => <option key={value} value={value}>{label}</option>)}
      </select></label>
    </div>
    {!loading && !error && data && <p className="muted" role="status">파일 {shownCount}개{filtered && <> · <button type="button" onClick={resetFilters}>검색·필터 초기화</button></>}</p>}
    {loading && !data && <p role="status">파일을 확인하고 있어요.</p>}
    {error && <p role="alert">{error} <button type="button" onClick={() => void refresh().catch(() => {})}>파일 목록 다시 불러오기</button></p>}
    {submissionPending && <p role="status">완료 점검 정보를 확인하고 있어요.</p>}
    {planError && <p role="alert">완료 점검 정보를 확인하지 못했어요. <button type="button" onClick={() => void refreshPlan().catch(() => {})}>완료 점검 다시 확인</button></p>}
    {!loading && !error && !submissionPending && !(filter === 'submission' && planError) && !groups.length &&
      (filtered
        ? <Empty action={<button type="button" onClick={resetFilters}>검색·필터 초기화</button>}>일치하는 파일이 없어요.</Empty>
        : <Empty action={<a href={projectUrl(project, 'work')}>할 일에서 파일 첨부하기</a>}>할 일에 파일을 첨부하면 여기서도 볼 수 있어요.</Empty>)}
    {groups.map(([first, ...rest]) => {
      const title = first.work_title ?? taskTitles.get(first.work_id)
      return <article key={first.work_id}>
        {title && <a href={projectUrl(project, 'work/' + first.work_id)}>{title} →</a>}
        <FileRow file={first} key={first.attachment_id} projectId={project.id} pin={pinFor(first, pins)} />
        {!!rest.length && <div className="project-file-more">
          <h3>같은 할 일의 다른 파일 <small>{rest.length}개</small></h3>
          {rest.map(file => <FileRow key={file.attachment_id} projectId={project.id} file={file} pin={pinFor(file, pins)} />)}
        </div>}
      </article>
    })}
  </section>
}
