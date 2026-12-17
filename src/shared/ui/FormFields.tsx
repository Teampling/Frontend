import { useId, useState } from 'react'
import type { FormEvent, ReactNode } from 'react'
import { dateRangeReversed } from '../dates'

export function FormPanel({ title, onClose, closeDisabled = false, children }: {
  title: string; onClose?: () => void; closeDisabled?: boolean; children: ReactNode
}) {
  const headingId = useId()
  return <section className="form-panel" aria-labelledby={headingId}>
    <div className="form-panel-heading"><h2 id={headingId}>{title}</h2>{onClose && <button className="form-close" type="button" disabled={closeDisabled} onClick={onClose}>닫기</button>}</div>
    {children}
  </section>
}

export function readFields(event: FormEvent<HTMLFormElement>) {
  event.preventDefault()
  const fields = new FormData(event.currentTarget)
  return (name: string) => String(fields.get(name) ?? '').trim()
}

export function DateRangeFields({ initialStart = '', initialDue = '', required = false }: {
  initialStart?: string; initialDue?: string; required?: boolean
}) {
  const [start, setStart] = useState(initialStart)
  const [due, setDue] = useState(initialDue)
  const errorId = useId()
  const reversed = dateRangeReversed(start, due)

  const mark = required ? ' (필수)' : ' (선택)'
  return <div className="form-date-range">
    <label>시작일{mark}<input name="start" type="date" required={required} value={start} onChange={event => setStart(event.target.value)} /></label>
    <label>마감일{mark}<input name="due" type="date" required={required} min={start || undefined} value={due}
      onChange={event => setDue(event.target.value)} aria-invalid={reversed || undefined} aria-describedby={reversed ? errorId : undefined} /></label>
    {reversed && <p id={errorId} className="status-feedback is-error" role="alert">마감일은 시작일과 같거나 그 이후로 골라 주세요.</p>}
  </div>
}
