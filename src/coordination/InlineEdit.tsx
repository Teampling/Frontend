import { useEffect, useRef, useState } from 'react'
import type { ElementType, KeyboardEvent, ReactNode } from 'react'

type EditingProps = {
  name: string
  label: string
  raw: string
  onChange: (next: string) => void
  multiline?: boolean
  editPlaceholder?: string
  maxLength?: number
}

function Editor({ name, label, raw, onChange, multiline, editPlaceholder, maxLength, finish }: EditingProps & { finish: () => void }) {
  const field = useRef<HTMLInputElement | HTMLTextAreaElement>(null)
  useEffect(() => {
    const node = field.current
    if (!node) return
    node.focus()
    const end = node.value.length
    node.setSelectionRange(end, end)
  }, [])
  function keyDown(event: KeyboardEvent<HTMLInputElement | HTMLTextAreaElement>) {
    if (event.key === 'Escape') {
      event.preventDefault()
      event.stopPropagation()
      finish()
    } else if (!multiline && event.key === 'Enter') {
      event.preventDefault()
      finish()
    }
  }
  const shared = {
    ref: field as never,
    className: 'pf-inline-input',
    'data-pf-edit-input': name,
    'aria-label': `${label} 수정`,
    value: raw,
    maxLength,
    placeholder: editPlaceholder ?? '내용을 입력하세요',
    onChange: (event: { target: { value: string } }) => onChange(event.target.value),
    onBlur: finish,
    onKeyDown: keyDown,
  }
  if (multiline) {
    const rows = Math.min(8, Math.max(2, raw.split('\n').length + (raw.length > 90 ? 1 : 0)))
    return <textarea {...shared} rows={rows} />
  }
  return <input {...shared} type="text" />
}

export function InlineText({
  editable, name, label, value, raw, onChange, multiline, as = 'p', className, emptyClassName,
  placeholder, editPlaceholder, maxLength, children,
}: EditingProps & {
  editable: boolean
  value: string
  as?: ElementType
  className?: string
  emptyClassName?: string
  placeholder?: string
  children?: ReactNode
}) {
  const [editing, setEditing] = useState(false)
  const Tag = as
  if (!editable) {
    const classes = [className, value ? '' : (emptyClassName ?? 'pf-empty')].filter(Boolean).join(' ')
    return <Tag className={classes || undefined}>{value ? (children ?? value) : placeholder}</Tag>
  }
  if (editing) {
    const classes = [className, 'pf-editing'].filter(Boolean).join(' ')
    return <Tag className={classes} data-pf-edit={name} data-pf-editing="true">
      <Editor name={name} label={label} raw={raw} onChange={onChange} multiline={multiline}
        editPlaceholder={editPlaceholder} maxLength={maxLength} finish={() => setEditing(false)} />
    </Tag>
  }
  const classes = [className, value ? '' : (emptyClassName ?? 'pf-empty'), 'pf-editable'].filter(Boolean).join(' ')
  function start() { setEditing(true) }
  function keyDown(event: KeyboardEvent<HTMLElement>) {
    if (event.key === 'Enter' || event.key === 'F2' || event.key === ' ') {
      event.preventDefault()
      start()
    }
  }
  return <Tag className={classes} data-pf-edit={name} tabIndex={0} title="눌러서 수정"
    aria-label={`${label} — 눌러서 수정`} onClick={start} onKeyDown={keyDown}>
    {value ? (children ?? value) : placeholder}
  </Tag>
}

export function InlineBlock({
  editable, name, label, raw, onChange, multiline = true, editPlaceholder, maxLength,
  className, editClassName, children,
}: EditingProps & {
  editable: boolean
  className?: string
  editClassName?: string
  children: ReactNode
}) {
  const [editing, setEditing] = useState(false)
  if (!editable) return <>{children}</>
  if (editing) {
    return <div className={['pf-editing-block', editClassName].filter(Boolean).join(' ')} data-pf-edit={name} data-pf-editing="true">
      <Editor name={name} label={label} raw={raw} onChange={onChange} multiline={multiline}
        editPlaceholder={editPlaceholder} maxLength={maxLength} finish={() => setEditing(false)} />
    </div>
  }
  function start() { setEditing(true) }
  function keyDown(event: KeyboardEvent<HTMLDivElement>) {
    if (event.key === 'Enter' || event.key === 'F2' || event.key === ' ') {
      event.preventDefault()
      start()
    }
  }
  return <div className={['pf-editable-block', className].filter(Boolean).join(' ')} data-pf-edit={name}
    tabIndex={0} title="눌러서 수정" aria-label={`${label} — 눌러서 수정`} onClick={start} onKeyDown={keyDown}>
    {children}
  </div>
}
