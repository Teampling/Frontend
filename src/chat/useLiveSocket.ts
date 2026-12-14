import { useLayoutEffect, useRef, useState } from 'react'
import { getMe } from '../api/members'

type Event = { type?: string; data?: unknown }
type Connection = 'connecting' | 'ready' | 'offline'

export function useLiveSocket(path: string | undefined, token: string | null | undefined, onEvent: (event: Event) => void, onOpen?: () => void) {
  const socket = useRef<WebSocket | null>(null)
  const callbacks = useRef({ onEvent, onOpen })
  useLayoutEffect(() => { callbacks.current = { onEvent, onOpen } }, [onEvent, onOpen])
  const [connection, setConnection] = useState<Connection>('connecting')

  // Retire the previous socket in the same commit as the path/token change.
  useLayoutEffect(() => {
    if (!path || !token) return
    let active = true
    let retry: number | undefined
    let delay = 1000

    function connect() {
      if (!active) return
      setConnection('connecting')
      const url = new URL('/api' + path, location.href)
      url.protocol = url.protocol === 'https:' ? 'wss:' : 'ws:'
      const next = new WebSocket(url, ['teampling.v1', 'bearer.' + token])
      socket.current = next
      next.onopen = () => {
        if (!active || socket.current !== next) return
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
        setConnection('offline')
        if (code === 1008) {
          void getMe().catch(() => {})
          return
        }
        retry = window.setTimeout(connect, delay)
        delay = Math.min(delay * 2, 15000)
      }
    }

    connect()
    return () => {
      active = false
      window.clearTimeout(retry)
      socket.current?.close()
      socket.current = null
    }
  }, [path, token])

  function send(payload: object) {
    if (socket.current?.readyState !== WebSocket.OPEN) return false
    socket.current.send(JSON.stringify(payload))
    return true
  }

  return { connection, send }
}
