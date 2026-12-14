import { useEffect, useRef, useState } from 'react'
import { apiBlob } from '../api/client'

type Props = { projectId: string; workId: string; attachmentId: string; alt?: string; className?: string }

export function TaskThumbnail(props: Props) {
  return <Preview key={[props.projectId, props.workId, props.attachmentId].join('/')} {...props} />
}

function Preview({ projectId, workId, attachmentId, alt = '', className = '' }: Props) {
  const host = useRef<HTMLSpanElement>(null)
  const [src, setSrc] = useState<string>()
  const [failed, setFailed] = useState(false)
  useEffect(() => {
    const controller = new AbortController()
    let url: string | undefined
    async function load() {
      try {
        const file = await apiBlob(`/project/${projectId}/work/${workId}/attachments/${encodeURIComponent(attachmentId)}/thumbnail`, controller.signal)
        if (controller.signal.aborted) return
        url = URL.createObjectURL(file)
        setSrc(url)
      } catch { if (!controller.signal.aborted) setFailed(true) }
    }
    const observer = typeof IntersectionObserver === 'function' && new IntersectionObserver(entries => {
      if (entries.some(entry => entry.isIntersecting)) {
        if (observer) observer.disconnect()
        void load()
      }
    }, { rootMargin: '180px' })
    if (observer && host.current) observer.observe(host.current)
    else void load()
    return () => {
      controller.abort()
      if (observer) observer.disconnect()
      if (url) URL.revokeObjectURL(url)
    }
  }, [projectId, workId, attachmentId])
  return <span ref={host} className={'st-thumb ' + className}>
    {failed ? '미리보기 불가' : src && <img alt={alt} src={src} draggable={false} onError={() => setFailed(true)} />}
  </span>
}
