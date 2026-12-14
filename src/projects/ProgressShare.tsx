import { useRef, useState } from 'react'
import { flushSync } from 'react-dom'
import type { Project, Task } from '../data'
import { taskDeadline, teamDay } from '../tasks/taskDates'

function publicLabel(value: string) {
  return value.replace(/\S*(?:@|:\/\/|www\.)\S*/gi, '[비공개]').replace(/\s+/g, ' ').trim().slice(0, 80)
}

export function progressText(project: Project, now: Date, showTitles: boolean) {
  const open = project.tasks.filter(task => task.status !== '완료')
  const deadlines = open.map(task => ({ task, kind: taskDeadline(task, now)?.kind }))
  const lines = [showTitles ? publicLabel(project.name) : '팀 진행 상황', `${teamDay(now)} · 서울 기준`]
  function group(label: string, tasks: Task[]) {
    lines.push(`${label} ${tasks.length}건`)
    if (!showTitles) return
    for (const task of tasks.slice(0, 6)) lines.push(` · ${publicLabel(task.title)}`)
    if (tasks.length > 6) lines.push(` 외 ${tasks.length - 6}건`)
  }
  group('기한 지남', deadlines.filter(entry => entry.kind === 'overdue').map(entry => entry.task))
  group('오늘 마감', deadlines.filter(entry => entry.kind === 'today').map(entry => entry.task))
  group('검토 대기', open.filter(task => task.review_status === 'requested'))
  group('보완 필요', open.filter(task => task.review_status === 'changes'))
  lines.push('검토·보완은 마감 항목과 겹칠 수 있어요.')
  return lines.join('\n')
}

export function ProgressShare({ project }: { project: Project }) {
  const [titles, setTitles] = useState(false)
  const [status, setStatus] = useState('')
  const preview = useRef<HTMLTextAreaElement>(null)
  const attempt = useRef(0)
  const [previewTime, setPreviewTime] = useState(() => new Date())
  const text = progressText(project, previewTime, titles)
  async function copy() {
    const id = ++attempt.current
    const now = new Date()
    const copied = progressText(project, now, titles)
    setStatus('')
    flushSync(() => setPreviewTime(now))
    try {
      await navigator.clipboard.writeText(copied)
      if (attempt.current === id && preview.current?.value === copied) {
        setStatus('복사했어요. 단톡방에 붙여넣으세요.')
      }
    } catch {
      if (attempt.current === id && preview.current?.value === copied) {
        preview.current.select()
        setStatus('복사할 내용을 선택했어요. 직접 복사해 주세요.')
      }
    }
  }
  return <details className="progress-share" onToggle={e => {
    if (e.currentTarget.open) {
      setPreviewTime(new Date())
    } else {
      attempt.current++
      setTitles(false)
      setStatus('')
    }
  }}>
    <summary>단톡방용 진행 상황 복사</summary>
    <label><input type="checkbox" checked={titles} onChange={e => { attempt.current++; setTitles(e.target.checked); setPreviewTime(new Date()); setStatus('') }} /> 프로젝트명과 업무 제목 포함</label>
    <p>개인정보나 비공개 내용이 없는지 확인하세요. 자동으로 전송하지 않아요.</p>
    <textarea ref={preview} readOnly rows={8} aria-label="공유 내용 미리보기" value={text} />
    <button type="button" className="st-primary" onClick={() => void copy()}>내용 복사</button>
    <span role="status">{status}</span>
  </details>
}
