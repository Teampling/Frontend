import { useLayoutEffect, useRef, useState } from 'react'
import { getMe } from '../api/members'

type Event = { type?: string; data?: unknown }
// connecting: first attempt. reconnecting: dropped, retrying on its own.
// unauthorized: the server ended the session (1008) and will not be retried
// automatically. offline: no path/token to connect with.
export type LiveConnection = 'connecting' | 'ready' | 'reconnecting' | 'unauthorized' | 'offline'

export function useLiveSocket(path: string | undefined, token: string | null | undefined, onEvent: (event: Event) => void, onOpen?: () => void) {
  const socket = useRef<WebSocket | null>(null)
  const callbacks = useRef({ onEvent, onOpen })
  useLayoutEffect(() => { callbacks.current = { onEvent, onOpen } }, [onEvent, onOpen])
  const [connection, setConnection] = useState<LiveConnection>('connecting')
  const [attempt, setAttempt] = useState(0)
  const connectionRef = useRef(connection)
  connectionRef.current = connection

  // Retire the previous socket in the same commit as the path/token change.
  useLayoutEffect(() => {
    if (!path || !token) {
      setConnection('offline')
      return
    }
    let active = true
    let retry: number | undefined
    let delay = 1000
    let dropped = false

    function connect() {
      if (!active) return
      setConnection(dropped ? 'reconnecting' : 'connecting')
      const url = new URL('/api' + path, location.href)
      url.protocol = url.protocol === 'https:' ? 'wss:' : 'ws:'
      const next = new WebSocket(url, ['teampling.v1', 'bearer.' + token])
      socket.current = next
      next.onopen = () => {
        if (!active || socket.current !== next) return
        dropped = false
        delay = 1000
        setConnection('ready')
        callbacks.current.onOpen?.()
      }
      next.onmessage = ({ data }) => {
        if (!active || socket.current !== next || typeof data !== 'string') return
        let event: Event
        try { event = JSON.parse(data) } catch { return }
        if (event && typeof event === 'object') callbacks.current.onEvent(event)
      }
      next.onclose = ({ code }) => {
        if (!active || socket.current !== next) return
        socket.current = null
        dropped = true
        if (code === 1008) {
          setConnection('unauthorized')
          void getMe().catch(() => {})
          return
        }
        setConnection('reconnecting')
        retry = window.setTimeout(connect, delay)
        delay = Math.min(delay * 2, 15000)
      }
    }

    // When the browser comes back online, retry at once instead of waiting
    // out the backoff.
    function retryNow() {
      if (!active || retry === undefined) return
      window.clearTimeout(retry)
      retry = undefined
      delay = 1000
      connect()
    }
    window.addEventListener('online', retryNow)

    connect()
    return () => {
      active = false
      window.removeEventListener('online', retryNow)
      window.clearTimeout(retry)
      socket.current?.close()
      socket.current = null
    }
  }, [path, token, attempt])

  function send(payload: object) {
    if (socket.current?.readyState !== WebSocket.OPEN) return false
    socket.current.send(JSON.stringify(payload))
    return true
  }

  // Manual retry: restart the effect now, cancelling any scheduled backoff.
  // After an unauthorized close this is the only way back, e.g. once the
  // session has been renewed.
  function reconnect() {
    if (connectionRef.current === 'ready' || connectionRef.current === 'connecting') return
    setAttempt(value => value + 1)
  }

  return { connection, send, reconnect }
}
