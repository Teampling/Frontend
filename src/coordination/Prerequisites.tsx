import { useRef, useState } from 'react'
import type { Project } from '../data'
import { useAuth } from '../app/AuthProvider'
import { SearchField, searchMatches } from '../shared/ui/ListControls'
import { prerequisiteOptions, savePrerequisites, type PrerequisiteChange } from './prerequisiteChanges'
import { useTaskDependencies } from './taskDependencies'
import './prerequisites.css'

type PickerProps = {
  projectId: string; taskId?: string; standalone?: boolean; changes: PrerequisiteChange[]; onChange: (changes: PrerequisiteChange[]) => void
}

export function PrerequisitePicker({ projectId, taskId, changes, onChange, standalone }: PickerProps) {
  const memberId = useAuth().member?.id
  const [open, setOpen] = useState(Boolean(changes.length))
  const [query, setQuery] = useState('')
  const { data, unavailable } = useTaskDependencies(open || changes.length ? projectId : undefined, memberId)
  const options = data ? prerequisiteOptions(data, taskId, changes) : []
  const count = options.filter(option => option.checked).length
  function toggle(id: string, selected: boolean, linked: boolean) {
    const next = changes.filter(item => item.id !== id)
    if (selected !== linked) next.push({ id, add: selected })
    onChange(next)
  }
  function choices() {
    if (unavailable) return <p role="alert">먼저 끝낼 일을 불러오지 못했어요. <button type="button"
      onClick={() => window.dispatchEvent(new Event('teampling:activity'))}>다시 시도</button></p>
    if (!data) return <p role="status">할 일을 불러오는 중…</p>
    if (taskId && !data.works.some(work => work.id === taskId && work.can_edit_dependencies)) {
      return <p role="alert">먼저 끝낼 일을 변경할 권한이 없어요.</p>
    }
    const ids = new Set(options.map(({ work }) => work.id))
    const matches = options.filter(({ work, owners }) => searchMatches(query, work.title, owners))
    return <>
      {changes.some(item => item.add && !ids.has(item.id)) && <p role="alert">선택한 할 일이 삭제됐어요.{' '}
        <button type="button" onClick={() => onChange(changes.filter(item => ids.has(item.id)))}>삭제된 할 일 선택 해제</button></p>}
      {!options.length ? <p>연결할 다른 할 일이 없어요.</p> : <>
        <p>이 할 일을 시작하기 전에 끝내야 할 일을 모두 선택하세요.</p>
        <SearchField label="먼저 끝낼 일 검색" placeholder="제목이나 담당자로 찾기" value={query} onChange={setQuery} />
        <div className="st-options">{matches.length ? matches.map(({ work, checked, linked, cycle, owners }) =>
          <label key={work.id}>
            <input type="checkbox" value={work.id} checked={checked} disabled={cycle && !checked}
              onChange={event => toggle(work.id, event.target.checked, linked)} />
            <span>{work.title}<small>{work.state === 'done' ? '완료 · ' : ''}담당 {owners}{cycle && ' · 순환 연결 불가'}</small></span>
          </label>) : '검색 결과가 없어요.'}</div>
      </>}
    </>
  }
  if (standalone) return <div className="tp-prerequisite-picker">
    <button type="button" aria-expanded={open} onClick={() => setOpen(value => !value)}>
      {open ? '선택 목록 닫기' : '먼저 끝낼 일 변경'}</button>
    {open && choices()}
  </div>
  return <details className="tp-prerequisite-picker" open={open} onToggle={event => setOpen(event.currentTarget.open)}>
    <summary>먼저 끝낼 일 {count ? `· ${count}개 선택` : '(선택)'}</summary>
    {open && choices()}
  </details>
}

// A leader who isn't a contributor can change links, not the task plan.
export function LeaderDependencies({ project, taskId }: { project: Project; taskId: string }) {
  const memberId = useAuth().member?.id
  if (!memberId || memberId !== project.leader_id) return null
  return <LeaderPicker key={`${memberId}/${project.id}/${taskId}`} projectId={project.id} taskId={taskId} />
}

function LeaderPicker({ projectId, taskId }: { projectId: string; taskId: string }) {
  const [changes, setChanges] = useState<PrerequisiteChange[]>([])
  const [pending, setPending] = useState(false)
  const [error, setError] = useState('')
  const [saved, setSaved] = useState(false)
  const lock = useRef(false)
  async function save() {
    if (lock.current || !changes.length) return
    lock.current = true
    setPending(true)
    setError('')
    try {
      await savePrerequisites(projectId, taskId, changes, setChanges)
      setSaved(true)
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : '연결을 저장하지 못했어요.')
    } finally {
      lock.current = false
      setPending(false)
      window.dispatchEvent(new Event('teampling:activity'))
    }
  }
  return <fieldset disabled={pending} className="tp-leader-links" aria-label="먼저 끝낼 일 변경">
    <PrerequisitePicker standalone {...{ projectId, taskId, changes }} onChange={next => {
      setError(''); setSaved(false); setChanges(next)
    }} />
    {error && <p role="alert">{error}</p>}
    {saved && <p role="status">연결을 저장했어요.</p>}
    {(changes.length > 0 || pending) && <button type="button" onClick={save}>{pending ? '저장 중…' : '연결 저장'}</button>}
  </fieldset>
}
