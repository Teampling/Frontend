import type { Project, Task } from '../data'
import type { Snapshot } from '../coordination/api'
import { taskDeadline, teamDay, teamTime, timedEnd } from '../tasks/taskDates'

export type ShareTask = Task & { reviewIdentity?: string }
export type ShareProject = Omit<Project, 'tasks'> & Pick<Snapshot, 'dependencies'> & { tasks: ShareTask[] }
export type Mode = 'today' | 'meeting'
export type Selection = { mode: Mode; ids: string[]; names: string[]; includeProject: boolean; pin?: string; draft?: string }
export const modes = { today: '오늘 요청', meeting: '회의 후 정리' }

export function publicLabel(value: string, project?: Project) {
  let label = value.normalize('NFKC').replace(/[\u200b-\u200f\u202a-\u202e\ufeff]/g, '')
    .replace(/\S*(?:@|:\/\/|www\.)\S*|(?:[\p{L}\d-]+\.)+(?:[a-z]{2,}|한국|컴|넷)\S*|(?:\d{1,3}\.){3}\d{1,3}\S*/giu, '[비공개]')
    .replace(/(?:내선(?:번호)?|연락처|전화|ext\.?)\s*[:.#-]?\s*[\d -]+|(?:\+?82[ -]?)?0?\d{1,2}[ .()-]*\d{3,4}[ .-]*\d{4}|\d{3,4}-\d{4}/gi, '[비공개]')
    .replace(/\s+/g, ' ').trim()
  for (const person of project?.member_records ?? []) {
    if (person.username) label = label.replaceAll(person.username.normalize('NFKC'), '[비공개]')
  }
  return label
}

function deadline(task: Task, now: Date) {
  const info = taskDeadline(task, now)
  if (!info) return { label: task.status === '완료' ? '완료' : '기한 정해 주세요', days: Infinity }
  const day = info.days === 0 ? '오늘' : info.days === 1 ? '내일' : task.due.slice(5).replace('-', '/')
  const time = timedEnd(task)
  const late = info.kind === 'overdue'
  return { label: day + (time ? ` ${teamTime(time)}` : '') + (late ? ' 마감 지남' : '까지'), days: late ? -1 : info.days }
}

export function shareRows(project: ShareProject, now: Date, mode: Mode) {
  const tasks = new Map(project.tasks.map(task => [task.id, task]))
  const parents = new Map<string, string[]>()
  for (const { work_id, upstream_id } of project.dependencies) {
    parents.set(work_id, [...(parents.get(work_id) ?? []), upstream_id])
  }
  function blockers(id: string) {
    const pending = new Set(parents.get(id))
    const waiting: Task[] = []
    for (const key of pending) {
      const parent = tasks.get(key)
      if (!parent) continue
      if (parent.status !== '완료') waiting.push(parent)
      else for (const next of parents.get(key) ?? []) pending.add(next)
    }
    return waiting
  }
  function title(task: Task) {
    return task.source_message_id ? `대화에서 만든 할 일 ${task.work_number ?? ''}`.trim() : publicLabel(task.title, project)
  }
  return [...tasks.values()].map(task => {
    const done = task.status === '완료'
    const review = task.review_status === 'requested'
    const changes = task.review_status === 'changes'
    const waiting = done ? [] : blockers(task.id)
    const empty = !task.assignee_ids?.length
    const { label, days } = deadline(task, now)
    const needsAction = review || changes || empty || waiting.length > 0
    const recent = !task.updated_at || teamDay(task.updated_at) === teamDay(now)
    const suggested = done ? mode === 'meeting' && recent : needsAction || days <= (mode === 'today' ? 0 : 1)
    const rank = days < 0 ? 0 : review || changes ? 1 : done ? 4 : needsAction ? 2 : 3
    const recipients = done ? [] : review ? (task.reviewer_id ? [task.reviewer_id] : []) : task.assignee_ids ?? []
    const action = review ? '검토 후 확인 부탁해요' : changes ? '보완 후 다시 검토 요청해 주세요'
      : task.review_status === 'approved' ? '승인된 결과를 확인하고 완료로 바꿔 주세요'
      : days < 0 ? '가능한 완료 시간을 알려 주세요' : '마무리하고 결과를 올려 주세요'
    const requests: string[] = []
    if (!done && empty) requests.push('담당자를 정해 주세요')
    if (waiting.length) requests.push(`‘${waiting.map(title).join('’, ‘')}’ 먼저 끝내 주세요`)
    const prefix = `${label} · ${title(task)}`
    const line = (names: string[]) => {
      if (done) return prefix
      const people = project.member_records?.filter(person => names.includes(person.id) && recipients.includes(person.id))
        .map(person => `${publicLabel(person.username)}님`).join(', ')
      const target = people || (review ? '검토자님' : empty ? '' : '담당자님')
      const steps = [...requests]
      if (review || changes || !steps.length) steps.push(`${target} ${action}`.trim())
      return `${prefix} → ${steps.join(' · ')}`
    }
    const identity = JSON.stringify([task.status, task.review_status, task.reviewer_id, task.assignee_ids, task.end_date,
      task.attachment_count, task.updated_at, task.reviewIdentity, waiting.map(item => item.id)])
    return { id: task.id, line, recipients, identity, rank, suggested, done, days, due: task.end_date || task.due,
      caution: !!task.source_message_id || line([]).includes('[비공개]'), updated: task.updated_at ?? '' }
  }).sort((a, b) => a.rank - b.rank || (a.done ? b.updated.localeCompare(a.updated) : a.due.localeCompare(b.due)))
}

type Rows = ReturnType<typeof shareRows>
export function defaultRows(rows: Rows) {
  return rows.filter(row => row.suggested).slice(0, 6).map(row => row.id)
}

export function selectedRows(rows: Rows, selection: Selection) {
  return rows.filter(row => selection.ids.includes(row.id))
    .sort((a, b) => Number(b.id === selection.pin) - Number(a.id === selection.pin))
}

export function shareChanges(previous: ShareProject, latest: ShareProject, before: Date, now: Date, options: Selection) {
  const rows = (p: ShareProject, time: Date) => new Map(shareRows(p, time, options.mode).map(row => [row.id, row]))
  const old = rows(previous, before)
  const next = rows(latest, now)
  const changes: string[] = []
  if (options.includeProject && previous.name !== latest.name) changes.push(`프로젝트명 변경: ${publicLabel(latest.name, latest)}`)
  for (const id of options.ids) {
    const a = old.get(id), b = next.get(id)
    if (!a) continue
    if (!b) changes.push(`삭제됨: ${a.line(options.names)}`)
    else {
      const oldLine = a.line(options.names), newLine = b.line(options.names)
      if (oldLine !== newLine) changes.push(`이전: ${oldLine}\n변경: ${newLine}`)
      else if (a.identity !== b.identity) changes.push(`할 일이 업데이트됐어요: ${newLine}`)
    }
  }
  for (const row of next.values()) {
    if (row.suggested && !old.get(row.id)?.suggested && !options.ids.includes(row.id)) changes.push(`새 요청 (미선택): ${row.line([])}`)
  }
  return changes
}

export function shareCopyPreview(previous: ShareProject, latest: ShareProject, before: Date, now: Date, selection: Selection) {
  const changes = shareChanges(previous, latest, before, now, selection)
  const generated = { ...selection, draft: undefined }
  if (!changes.length && progressText(previous, before, generated) !== progressText(latest, now, generated)) {
    changes.push('문구 또는 순서가 바뀌었어요.')
  }
  return { text: progressText(latest, now, selection), changes }
}

// Keep the compact count-based export for consumers that do not pass a selection.
function summary(project: Project, now: Date, titles: boolean) {
  const open = project.tasks.filter(task => task.status !== '완료')
  const lines = [titles ? publicLabel(project.name, project) : '팀 진행 상황']
  function group(label: string, tasks: Task[]) {
    if (!tasks.length) return
    lines.push(`${label} ${tasks.length}건`)
    if (titles) for (const task of tasks) lines.push(` · ${publicLabel(task.title, project)}`)
  }
  group('기한 지남', open.filter(task => taskDeadline(task, now)?.kind === 'overdue'))
  group('오늘 마감', open.filter(task => taskDeadline(task, now)?.kind === 'today'))
  group('검토 대기', open.filter(task => task.review_status === 'requested'))
  group('보완 필요', open.filter(task => task.review_status === 'changes'))
  return lines.join('\n') + '\n'
}

export function progressText(project: Project & Partial<Pick<Snapshot, 'dependencies'>>, now: Date, selection: boolean | Selection) {
  if (typeof selection === 'boolean') return summary(project, now, selection)
  if (selection.draft != null) return selection.draft
  const selected = selectedRows(shareRows({ dependencies: [], ...project }, now, selection.mode), selection)
  if (!selected.length) return ''
  const heading = (selection.includeProject ? `[${publicLabel(project.name, project)}] ` : '') + modes[selection.mode]
  return [heading, ...selected.map(row => row.line(selection.names))].join('\n')
}
