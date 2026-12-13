import { useState } from 'react'
import { parts } from '../studio'

function CopyLink({ url }: { url: string }) {
  const [status, setStatus] = useState('')
  async function copy() {
    try {
      await navigator.clipboard.writeText(url)
      setStatus('복사됨')
    } catch {
      setStatus('자동 복사에 실패했어요.')
      window.prompt('주소를 복사하세요.', url)
    }
  }
  return <>
    <button type="button" className="copy-url" style={{ minWidth: 44, minHeight: 44 }} aria-label={new URL(url).host + ' 링크 복사'} onClick={() => void copy()}>복사</button>
    <span className="smart-copy-status" role="status">{status && ' ' + status}</span>
  </>
}

export function SmartText({ text }: { text: string }) {
  return <span className="smart-text">{parts(text).map((part, i) => part.href
    ? <span key={i}><a href={part.href} target="_blank" rel="noopener noreferrer">{part.text}</a> <small className="smart-link-host">{part.host}</small> <CopyLink key={part.href} url={part.href} /></span>
    : part.text)}</span>
}
