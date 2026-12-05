import { useRef, useState } from 'react'
import { currentMemberId, localId as uid, statuses, workStates } from '../data'
import type { Project, Status, Task } from '../data'
import { dateRangeReversed } from '../shared/dates'
import { projectMembers } from '../shared/project'
import type { UpdateProject } from '../shared/project'
import { useListState } from '../shared/storage'
import { Empty } from '../shared/ui/Content'
import { DateRangeFields, FormPanel, readFields } from '../shared/ui/FormFields'
import { SearchField, searchMatches } from '../shared/ui/ListControls'

export function TaskEditor({ project, task, update, onClose, onDelete }: {
  project: Project; task?: Task; update: UpdateProject; onClose: () => void; onDelete?: () => boolean
}) {
  const members = projectMembers(project)
  const [draft, setDraft] = useListState<{
    fields?: Record<string, string>; ids?: string[]; legacy?: string | null
  }>('task-draft-' + project.id + '/' + (task?.id ?? 'new'), {})
  const selectedIds = draft.ids ?? [...new Set(task?.assignee_ids ?? [])]
  const [saveError, setSaveError] = useState('')
  const [assigneeQuery, setAssigneeQuery] = useState('')
  const newTaskId = useRef<string | undefined>(undefined)
  const assigneeSearch = useRef<HTMLInputElement>(null)
  const selectedSummary = useRef<HTMLElement>(null)
  const selected = new Set(selectedIds)
  const matchingMembers = members.filter(member => searchMatches(assigneeQuery, member.username))
  const memberNames = new Map(members.map(member => [member.id, member.username]))
  const legacyName = draft.legacy === undefined && !task?.assignee_ids?.length ? task?.assignee : draft.legacy ?? undefined
  const legacyAssignee = selectedIds.length ? undefined : legacyName

  function toggleAssignee(id: string, checked: boolean) {
    setDraft(current => ({
      ...current,
      legacy: checked ? null : current.legacy,
      ids: checked ? [...new Set([...selectedIds, id])] : selectedIds.filter(value => value !== id),
    }))
  }

  return <FormPanel title={task ? '할 일 수정' : '새 할 일'} onClose={onClose}>
    <form className="edit-form" onChange={event => {
      const fields = Object.fromEntries([...new FormData(event.currentTarget)].map(([name, value]) => [name, String(value)]))
      setDraft(current => ({ ...current, fields }))
    }} onSubmit={event => {
      const field = readFields(event)
      if (dateRangeReversed(field('start'), field('due'))) return
      if (!field('detail')) {
        const content = event.currentTarget.elements.namedItem('detail') as HTMLTextAreaElement
        content.setCustomValidity('업무 내용을 입력하세요.')
        content.reportValidity()
        return
      }
      const status = field('status') as Status
      const saved: Task = {
        ...task, id: task?.id ?? (newTaskId.current ??= uid()), author_id: task?.author_id ?? currentMemberId,
        title: field('title'), detail: field('detail'), assignee: legacyAssignee, assignee_ids: selectedIds,
        start_date: field('start'), end_date: field('due'), due: field('due'), status, state: workStates[status],
      }
      if (!update(project.id, value => {
        const existing = value.tasks.find(item => item.id === saved.id)
        if (task ? existing?.author_id !== currentMemberId : existing) return value
        return { ...value, tasks: task ? value.tasks.map(item => item.id === task.id ? saved : item) : [...value.tasks, saved] }
      })) return
      setDraft({})
      onClose()
    }}>
      <p className="muted">작성 중인 내용은 이 탭의 초안으로 유지됩니다.</p>
      <label>업무명<input name="title" required pattern=".*\S.*" title="공백 외의 내용을 입력하세요." autoFocus defaultValue={draft.fields?.title ?? task?.title ?? ''} /></label>
      <label>업무 내용<textarea name="detail" required onInput={event => event.currentTarget.setCustomValidity('')} defaultValue={draft.fields?.detail ?? task?.detail ?? ''} /></label>
      <fieldset className="assignee-picker">
        <legend>담당자</legend>
        <details className="assignee-disclosure">
          <summary><span>담당자 선택</span><small>{selectedIds.length ? `${selectedIds.length}명 선택` : legacyAssignee || '미지정'}</small></summary>
        <SearchField className="assignee-search" label="담당자 검색" placeholder="팀원 이름으로 찾기" inputRef={assigneeSearch} value={assigneeQuery} onChange={setAssigneeQuery} />
        <div className="assignee-summary">
          <p role="status">{selectedIds.length ? `${selectedIds.length}명 선택` : legacyAssignee ? `이전 담당자: ${legacyAssignee}` : '선택한 담당자 없음'}</p>
          {legacyAssignee && <button type="button" onClick={() => {
            assigneeSearch.current?.focus()
            setDraft(current => ({ ...current, legacy: null }))
          }}>이전 담당자 해제</button>}
          {selectedIds.length > 0 && <details>
            <summary ref={selectedSummary}>선택한 담당자 관리</summary>
            <ul className="assignee-selected">{selectedIds.map(id => {
              const label = memberNames.get(id) ?? '알 수 없는 팀원'
              return <li key={id}><span>{label}</span><button type="button" aria-label={label + ' 선택 해제'} onClick={() => {
                if (selectedIds.length > 1) selectedSummary.current?.focus()
                else assigneeSearch.current?.focus()
                toggleAssignee(id, false)
              }}>해제</button></li>
            })}</ul>
          </details>}
        </div>
        <div className="assignee-options">
          {matchingMembers.length ? matchingMembers.map(member => <label className="check assignee-option" key={member.id}>
            <input type="checkbox" checked={selected.has(member.id)} onChange={event => toggleAssignee(member.id, event.target.checked)} />
            <span>{member.username}</span>
          </label>) : <Empty>{assigneeQuery.trim() ? '검색 결과가 없어요.' : '선택할 팀원이 없어요.'}</Empty>}
        </div>
        </details>
      </fieldset>
      <DateRangeFields initialStart={draft.fields?.start ?? task?.start_date} initialDue={draft.fields?.due ?? task?.due} required />
      <label>상태<select name="status" defaultValue={draft.fields?.status ?? task?.status ?? statuses[0]}>{statuses.map(status => <option key={status}>{status}</option>)}</select></label>
      <p className="status-feedback is-error" role="status">{saveError}</p>
      <div className="actions form-footer"><button className="primary">저장</button>{onDelete && <button type="button" className="form-delete" onClick={() => {
        if (!window.confirm('이 업무를 삭제할까요? 이 작업은 되돌릴 수 없습니다.')) return
        if (onDelete()) setDraft({})
      }}>삭제</button>}</div>
    </form>
  </FormPanel>
}
