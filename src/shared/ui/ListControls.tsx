import { useId, useLayoutEffect, useRef } from 'react'
import type { RefObject } from 'react'

export function More({ shown, total, label, nextId, onMore }: { shown: number; total: number; label: string; nextId?: string; onMore: () => void }) {
  const requestedFocus = useRef<string | undefined>(undefined)
  useLayoutEffect(() => {
    if (!requestedFocus.current) return
    document.getElementById(requestedFocus.current)?.focus()
    requestedFocus.current = undefined
  }, [shown])

  return <div className="list-more">
    <small aria-live="polite">{Math.min(shown, total)} / {total}개 표시</small>
    <button type="button" aria-disabled={shown >= total} onClick={() => {
      if (shown >= total) return
      requestedFocus.current = nextId
      onMore()
    }}>{shown < total ? label + ' 더 보기' : '모두 표시됨'}</button>
  </div>
}

export function searchMatches(query: string, ...values: string[]) {
  return query.trim().toLocaleLowerCase().split(/\s+/).every(term =>
    values.some(value => value.toLocaleLowerCase().includes(term)))
}

export function SearchField({ label, placeholder, value, onChange, className = '', inputRef }: {
  label: string; placeholder: string; value: string; onChange: (value: string) => void
  className?: string; inputRef?: RefObject<HTMLInputElement | null>
}) {
  const id = useId()
  const localRef = useRef<HTMLInputElement>(null)
  const field = inputRef ?? localRef
  return <div className={`list-search search-field ${className}`}>
    <label htmlFor={id}>{label}</label>
    <div className="search-control">
      <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" aria-hidden="true"><circle cx="10.5" cy="10.5" r="5.5" /><path d="m15 15 4 4" strokeLinecap="round" /></svg>
      <input id={id} ref={field} type="search" placeholder={placeholder} value={value} onChange={event => onChange(event.target.value)}
        onKeyDown={event => { if (event.key === 'Enter' && !event.nativeEvent.isComposing) event.preventDefault() }} />
      {value && <button type="button" className="search-clear" aria-label={label + ' 지우기'} onClick={() => {
        onChange('')
        field.current?.focus()
      }}>×</button>}
    </div>
  </div>
}
