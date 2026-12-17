import { useEffect, useLayoutEffect, useRef, useState } from 'react'
import type { ReactNode } from 'react'
import { apiErrorMessage } from '../api/client'
import { findMessages, type ChatMessage } from '../api/messaging'
import { formatDateTimeLabel } from '../shared/deadlines'
import { highlightParts, historyRangeLabel, searchSize } from './actions'

export function HistorySearch({ roomId, renderMessage, close }: {
  roomId: string; renderMessage: (message: ChatMessage) => ReactNode; close: () => void
}) {
  const [query, setQuery] = useState('')
  const [offset, setOffset] = useState(0)
  const [around, setAround] = useState('')
  const [rows, setRows] = useState<ChatMessage[]>([])
  const [error, setError] = useState('')
  const [retry, setRetry] = useState(0)
  const [loading, setLoading] = useState(false)
  const highlight = useRef<HTMLDivElement>(null)
  const list = useRef<HTMLDivElement>(null)
  const q = query.trim()
  useEffect(() => {
    setRows([])
    setError('')
    setLoading(Boolean(q))
    if (!q) return
    const controller = new AbortController()
    const timer = window.setTimeout(async () => {
      try {
        const result = await findMessages(roomId, around ? { around } : { q, offset }, controller.signal)
        if (controller.signal.aborted) return
        const scoped = result.filter(message => message.chat_room_id === roomId)
        if (around && !scoped.some(message => message.id === around)) setError('원문을 찾을 수 없어요.')
        else setRows(around ? scoped.reverse() : scoped)
      } catch (cause) {
        if (!controller.signal.aborted) setError(apiErrorMessage(cause))
      } finally {
        if (!controller.signal.aborted) setLoading(false)
      }
    }, around || offset ? 0 : 250)
    return () => { window.clearTimeout(timer); controller.abort() }
  }, [q, roomId, offset, around, retry])

  useLayoutEffect(() => {
    if (highlight.current) {
      highlight.current.focus({ preventScroll: true })
      highlight.current.scrollIntoView({ block: 'center' })
    } else if (list.current) list.current.scrollTop = 0
  }, [rows])

  return <section className="history-search" aria-label="대화 내용 검색" onKeyDown={event => {
    if (event.key === 'Escape' && !event.nativeEvent.isComposing) {
      if (around) setAround('')
      else close()
    }
  }}>
    <div className="history-tools">
      {around ? <button type="button" onClick={() => setAround('')}>← 검색 결과</button> :
        <input type="search" autoFocus maxLength={200} aria-label="이 방의 메시지 내용 검색" placeholder="이 방의 메시지 내용으로 찾기" value={query}
          onChange={event => { setQuery(event.target.value); setOffset(0) }} />}
      <button type="button" onClick={close}>대화로</button>
    </div>
    {!around && q && !loading && !error && <p className="muted" role="status">{historyRangeLabel(offset, rows.length)}</p>}
    <div className="messages history-hits" ref={list} aria-busy={loading}>
      {loading && <p role="status">찾는 중…</p>}
      {error && <p role="alert">{error} <button type="button" onClick={() => setRetry(value => value + 1)}>{around ? '원문 다시 불러오기' : '검색 다시 시도'}</button></p>}
      {!error && !loading && !rows.length && <p className="muted" role="status">{!q ? '이전 대화까지 메시지 내용으로 검색해요.' : historyRangeLabel(offset, 0)}</p>}
      {around ? rows.map(message => <div key={message.id} className="history-line" tabIndex={-1}
        ref={message.id === around ? highlight : undefined} data-match={message.id === around}>
        {renderMessage(message)}
      </div>) : rows.map(message => <button key={message.id} type="button" className="history-result" onClick={() => setAround(message.id)}>
        <small>{message.sender?.username || '알 수 없는 발신자'} · <time dateTime={message.created_at}>{formatDateTimeLabel(message.created_at)}</time> · 원문 보기</small>
        <span>{highlightParts(message.content, q).map((part, index) => part.match
          ? <mark key={index}>{part.text}</mark> : part.text)}</span>
      </button>)}
    </div>
    {!around && q && (offset > 0 || rows.length === searchSize) && <div className="history-tools">
      {offset > 0 && <button type="button" disabled={loading} onClick={() => setOffset(offset - searchSize)}>더 최근 결과</button>}
      {rows.length === searchSize && <button type="button" disabled={loading} onClick={() => setOffset(offset + searchSize)}>더 오래된 결과</button>}
    </div>}
  </section>
}
