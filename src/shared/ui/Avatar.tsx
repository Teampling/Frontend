import { useState } from 'react'

export function Avatar({ name, src, group = false }: { name: string; src?: string; group?: boolean }) {
  const [failedSource, setFailedSource] = useState<string>()
  return <span className={'avatar chat-avatar' + (group ? ' group-avatar' : '')} aria-hidden="true">
    {src && failedSource !== src ? <img src={src} alt="" onError={() => setFailedSource(src)} />
      : group ? <span>팀</span> : name.trim().slice(0, 1) || '·'}
  </span>
}
