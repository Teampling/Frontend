import { useCallback, useState } from 'react'
import { apiBlob, apiErrorMessage, apiRequest } from '../api/client'
import { useResource } from '../app/useResource'
import type { Project } from '../data'
import { Heading } from '../shared/ui/Content'
import { taskUrl } from '../tasks/model'
import { TaskThumbnail } from '../tasks/TaskThumbnail'

type Artifact = {
  work_id: string; attachment_id: string; filename: string; content_type: string
  size_bytes: number; version: number | null; created_at: string; approved: boolean; latest: boolean
}

export function fileGroups(files: Artifact[], query: string) {
  const groups = new Map<string, Artifact[]>()
  const search = query.normalize().trim().toLowerCase()
  for (const file of files) {
    if (!file.filename.normalize().toLowerCase().includes(search)) continue
    if (!groups.has(file.work_id)) groups.set(file.work_id, [])
    groups.get(file.work_id)!.push(file)
  }
  const order = (a: Artifact, b: Artifact) => Number(b.approved) - Number(a.approved)
    || Number(b.latest) - Number(a.latest) || b.created_at.localeCompare(a.created_at)
  return [...groups.values()].map(group => group.sort(order)).sort(([a], [b]) => order(a, b))
}

function FileRow({ projectId, file }: { projectId: string; file: Artifact }) {
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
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
    <div><strong>{file.filename}</strong><small>
      {file.approved ? '승인본' : file.latest ? '최근 첨부' : '이전 첨부'}{file.version != null && ` · v${file.version}`}
      {' · '}{Math.ceil(file.size_bytes / 1024).toLocaleString('ko-KR')} KB · {new Date(file.created_at).toLocaleString('ko-KR', { timeZone: 'Asia/Seoul' })}
    </small>{error && <span role="alert">{error}</span>}</div>
    <button type="button" disabled={busy} onClick={() => void download()}>{busy ? '받는 중' : '다운로드'}</button>
  </div>
}

export function ProjectFiles({ project }: { project: Project }) {
  const [query, setQuery] = useState('')
  const load = useCallback(async (publish: (partial: Artifact[]) => void, signal: AbortSignal) => {
    const files = new Map<string, Artifact>()
    for (let page = 1; ; page++) {
      const rows = await apiRequest<Artifact[]>(`/project/${project.id}/work-files?page=${page}&size=100`, { signal })
      const before = files.size
      for (const row of rows) files.set(row.attachment_id, row)
      if (rows.length < 100 || before === files.size) return [...files.values()]
      publish([...files.values()])
    }
  }, [project.id])
  const { data, loading, error, refresh } = useResource(project.id, load)
  const groups = fileGroups(data ?? [], query)
  const tasks = new Map(project.tasks.map(task => [task.id, task]))
  return <section className="project-files"><Heading title="할 일에 첨부된 자료" />
    <input type="search" aria-label="파일명 검색" placeholder="파일명 검색" value={query} onChange={e => setQuery(e.target.value)} />
    {loading && <p role="status">파일을 확인하고 있어요.</p>}
    {error && <p role="alert">{error} <button onClick={() => void refresh().catch(() => {})}>다시 시도</button></p>}
    {!loading && !error && !groups.length && <p>{query ? '일치하는 파일이 없어요.' : '할 일에 파일을 첨부하면 여기서도 볼 수 있어요.'}</p>}
    {groups.map(([first, ...rest]) => {
      const task = tasks.get(first.work_id)
      return <article key={first.work_id}>
        {task && <a href={taskUrl(project, task)}>{task.title} →</a>}
        <FileRow file={first} key={first.attachment_id} projectId={project.id} />
        {!!rest.length && <details><summary>같은 업무의 다른 파일 {rest.length}개</summary>
          {rest.map(file => <FileRow key={file.attachment_id} projectId={project.id} file={file} />)}
        </details>}
      </article>
    })}
  </section>
}
