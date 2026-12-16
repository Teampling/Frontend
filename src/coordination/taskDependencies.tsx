import { useEffect, useState } from 'react'
import type { Project } from '../data'
import type { RouteLinkClick } from '../shared/navigation'
import { observeVisibleRefresh } from '../submission/freshness'
import { coordinationApi, type Snapshot, type Work } from './api'
import { originalWorkUrl } from './routes'

export type DependencyData = Pick<Snapshot, 'works' | 'people' | 'dependencies'>

export function dependencyGraph(data: DependencyData) {
  const works = new Map(data.works.map(work => [work.id, work]))
  const people = new Map(data.people.map(person => [person.id, person.name]))
  const before = new Map<string, string[]>()
  const after = new Map<string, string[]>()
  for (const { work_id, upstream_id } of data.dependencies) {
    if (!works.has(work_id) || !works.has(upstream_id)) continue
    if (!before.has(work_id)) before.set(work_id, [])
    if (!after.has(upstream_id)) after.set(upstream_id, [])
    before.get(work_id)?.push(upstream_id)
    after.get(upstream_id)?.push(work_id)
  }
  function blockers(id: string) {
    if (works.get(id)?.state === 'done') return []
    const remaining = [...(before.get(id) ?? [])]
    const seen = new Set([id])
    const open: Work[] = []
    for (let i = 0; i < remaining.length; i++) {
      const next = remaining[i]
      if (seen.has(next)) continue
      seen.add(next)
      const item = works.get(next)
      if (item && item.state !== 'done') open.push(item)
      remaining.push(...(before.get(next) ?? []))
    }
    return open
  }
  return { works, before, after, blockers, owners: (work: Work) => work.assignee_ids.flatMap(id => people.get(id) ?? []).join(', ') || '미배정' }
}

type Graph = ReturnType<typeof dependencyGraph>

export function BlockedWork({ graph, projectId, workId, showTitleLink, onOpen }: {
  graph: Graph; projectId: string; workId: string; showTitleLink?: boolean; onOpen?: RouteLinkClick
}) {
  const work = graph.works.get(workId)
  const blockers = graph.blockers(workId)
  if (!work || !blockers.length) return null
  return <div className="tp-prerequisites"><strong>
    {showTitleLink ? <a href={originalWorkUrl(projectId, workId)} onClick={onOpen}>{work.title}</a> : work.title} 전에 끝낼 일:
  </strong><ul>{blockers.map(item => <li key={item.id}>
    <a href={originalWorkUrl(projectId, item.id)} onClick={onOpen}>{item.title}</a> <small>· 담당 {graph.owners(item)}</small>
  </li>)}</ul></div>
}

export function TaskDependencyList({ data, project, taskIds, onOpen }: {
  data: DependencyData; project: Project; taskIds: string[]; onOpen: RouteLinkClick
}) {
  const graph = dependencyGraph(data)
  const blocked = taskIds.filter(id => graph.works.get(id)?.blocked)
  return blocked.length ? <section className="tp-inbox-summary" aria-label="먼저 끝낼 일이 있는 할 일">
    <h2>먼저 끝낼 일이 있는 할 일</h2>
    {blocked.map(id => <BlockedWork key={id} graph={graph} projectId={project.id} workId={id} showTitleLink onOpen={onOpen} />)}
  </section> : null
}

export function useTaskDependencies(projectId?: string, memberId?: string) {
  const [data, setData] = useState<Snapshot>()
  const [unavailable, setUnavailable] = useState(false)
  useEffect(() => {
    if (!projectId || !memberId) return
    const id = projectId
    let controller: AbortController | undefined
    function refresh() {
      controller?.abort()
      const request = controller = new AbortController()
      void coordinationApi(id, '', 'GET', undefined, request.signal).then(snapshot => {
        if (request.signal.aborted) return
        setData(snapshot)
        setUnavailable(false)
      }, () => {
        if (request.signal.aborted) return
        setData(undefined)
        setUnavailable(true)
      })
    }
    refresh()
    const stop = observeVisibleRefresh(refresh)
    return () => { controller?.abort(); stop() }
  }, [memberId, projectId])
  return { data, unavailable }
}
