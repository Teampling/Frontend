import { ApiError } from '../api/client'
import { coordinationApi } from './api'
import { dependencyGraph, type DependencyData } from './taskDependencies'

// Persist only explicit choices. A teammate may change other links while this draft is open.
export type PrerequisiteChange = { id: string; add: boolean }

export function prerequisiteOptions(data: DependencyData, taskId: string | undefined, changes: PrerequisiteChange[]) {
  const graph = dependencyGraph(data)
  const linked = new Set(taskId ? graph.before.get(taskId) : [])
  const choices = new Map(changes.map(({ id, add }) => [id, add]))
  const downstream = new Set(taskId ? [taskId] : [])
  for (const id of downstream) {
    for (const next of graph.after.get(id) ?? []) downstream.add(next)
  }
  return data.works.filter(work => work.id !== taskId).map(work => ({
    work, owners: graph.owners(work), cycle: downstream.has(work.id), linked: linked.has(work.id),
    checked: choices.get(work.id) ?? linked.has(work.id),
  }))
}

export async function savePrerequisites(projectId: string, taskId: string, changes: PrerequisiteChange[],
  checkpoint: (remaining: PrerequisiteChange[]) => void) {
  if (!changes.length) return
  const current = await coordinationApi(projectId)
  if (!current.works.find(work => work.id === taskId)?.can_edit_dependencies) {
    throw new Error('먼저 끝낼 일을 변경할 권한이 없어요.')
  }
  const options = new Map(prerequisiteOptions(current, taskId, []).map(option => [option.work.id, option]))
  const pending = changes.filter(({ id, add }) => Boolean(options.get(id)?.linked) !== add)
  // Add first: don't remove an existing blocker if its replacement cannot be linked.
  pending.sort((a, b) => Number(b.add) - Number(a.add))
  checkpoint(pending)
  const cycle = (id: string) => new Error(`‘${options.get(id)?.work.title ?? '이 할 일'}’과 순서가 순환해요. 선택을 해제하세요.`)
  for (const { id, add } of pending) {
    if (!add) continue
    if (id === taskId || options.get(id)?.cycle) throw cycle(id)
    if (!options.has(id)) throw new Error('삭제된 할 일이 있어요. 선택을 해제하세요.')
  }
  for (const [index, { id, add }] of pending.entries()) {
    try {
      await coordinationApi(projectId, `/dependencies/${encodeURIComponent(taskId)}/${encodeURIComponent(id)}`, add ? 'PUT' : 'DELETE')
    } catch (error) {
      if (add && error instanceof ApiError && error.status === 409) throw cycle(id)
      throw error
    }
    checkpoint(pending.slice(index + 1))
  }
}
