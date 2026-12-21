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

function useInlineEdit(props: EditingProps) {
  const [editing, setEditing] = useState(false)
  function start() { setEditing(true) }
  function keyDown(event: KeyboardEvent<HTMLElement>) {
    if (event.key === 'Enter' || event.key === 'F2' || event.key === ' ') {
      event.preventDefault()
      start()
    }
  }
  return {
    editor: editing && <Editor {...props} finish={() => setEditing(false)} />,
    trigger: {
      'data-pf-edit': props.name,
      tabIndex: 0,
      title: '눌러서 수정',
      'aria-label': `${props.label} — 눌러서 수정`,
      onClick: start,
      onKeyDown: keyDown,
    },
  }
}

export function InlineText({
  editable, value, as: Tag = 'p', className, emptyClassName, placeholder, children, ...props
}: EditingProps & {
  editable: boolean
  value: string
  as?: ElementType
  className?: string
  emptyClassName?: string
  placeholder?: string
  children?: ReactNode
}) {
  const { editor, trigger } = useInlineEdit(props)
  const content = value ? (children ?? value) : placeholder
  const emptyClass = value ? '' : (emptyClassName ?? 'pf-empty')
  if (!editable) {
    const classes = [className, emptyClass].filter(Boolean).join(' ')
    return <Tag className={classes || undefined}>{content}</Tag>
  }
  if (editor) {
    const classes = [className, 'pf-editing'].filter(Boolean).join(' ')
    return <Tag className={classes} data-pf-edit={props.name} data-pf-editing="true">{editor}</Tag>
  }
  const classes = [className, emptyClass, 'pf-editable'].filter(Boolean).join(' ')
  return <Tag className={classes} {...trigger}>{content}</Tag>
}

export function InlineBlock({
  editable, multiline = true, className, editClassName, children, ...props
}: EditingProps & {
  editable: boolean
  className?: string
  editClassName?: string
  children: ReactNode
}) {
  const { editor, trigger } = useInlineEdit({ ...props, multiline })
  if (!editable) return <>{children}</>
  if (editor) {
    return <div className={['pf-editing-block', editClassName].filter(Boolean).join(' ')} data-pf-edit={props.name} data-pf-editing="true">
      {editor}
    </div>
  }
  return <div className={['pf-editable-block', className].filter(Boolean).join(' ')} {...trigger}>
    {children}
  </div>
}
