import { useState } from 'react'
import { parts } from '../studio'

function CopyLink({ url }: { url: string }) {
  const [status, setStatus] = useState('')
  async function copy() {
    try {
      await navigator.clipboard.writeText(url)
      setStatus('복사했어요.')
    } catch {
      setStatus('자동 복사에 실패했어요. 링크를 길게 눌러 복사해 주세요.')
    }
  }
  return <>
    <button type="button" className="copy-url" style={{ minWidth: 44, minHeight: 44 }} aria-label={new URL(url).host + ' 링크 복사'} onClick={() => void copy()}>복사</button>
    <span className="smart-copy-status" role="status">{status && ' ' + status}</span>
  </>
}

export function SmartText({ text }: { text: string }) {
  return <span className="smart-text">{parts(text).map((part, i) => part.href
    ? <span key={i} className="smart-link"><a href={part.href} target="_blank" rel="noopener noreferrer"
        aria-label={`${part.text} (새 창에서 열림)`} title="새 창에서 열림">{part.text}</a> <small className="smart-link-host">{part.host}</small> <CopyLink key={part.href} url={part.href} /></span>
    : part.text)}</span>
}
