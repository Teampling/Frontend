import { useEffect, useLayoutEffect, useRef, useState } from 'react'
import type { MouseEvent } from 'react'

export function useHashRoute() {
  const [route, setRoute] = useState(location.hash)
  const heading = useRef<HTMLHeadingElement>(null)
  const routeOrigins = useRef(new Map<string, string>())
  const pendingSource = useRef<{ target: string; source: string } | undefined>(undefined)
  const [returnTo, setReturnTo] = useState<string>()
  const routeScroll = useRef(new Map<string, number>())
  const previousRoute = useRef(route)
  useEffect(() => {
    const previousScrollRestoration = history.scrollRestoration
    history.scrollRestoration = 'manual'
    function onRoute() {
      if (location.hash !== previousRoute.current) routeScroll.current.set(previousRoute.current || '#home', window.scrollY)
      const pending = pendingSource.current
      setReturnTo(pending?.target === location.hash ? pending.source : undefined)
      pendingSource.current = undefined
      setRoute(location.hash)
    }
    window.addEventListener('hashchange', onRoute)
    return () => {
      window.removeEventListener('hashchange', onRoute)
      history.scrollRestoration = previousScrollRestoration
    }
  }, [])
  useLayoutEffect(() => {
    const from = previousRoute.current
    if (from === route) return
    previousRoute.current = route
    const origin = routeOrigins.current.get(JSON.stringify([route || '#home', from]))
    const returningToRoomList = route.endsWith('/rooms') && from.startsWith(route + '/')
    const roomPath = from.replace(/^#project\//, '').replace('/rooms/', '/')
    const originalLink = origin ? document.getElementById(origin) :
      returningToRoomList ? document.getElementById('project-room-' + roomPath) : null
    window.scrollTo({ top: routeScroll.current.get(route || '#home') ?? 0, behavior: 'instant' })
    if (originalLink && originalLink.getClientRects().length) originalLink.focus({ preventScroll: true })
    else heading.current?.focus({ preventScroll: true })
  }, [route])

  function rememberLink(event: MouseEvent<HTMLAnchorElement>) {
    if (event.button !== 0 || event.altKey || event.ctrlKey || event.metaKey || event.shiftKey) return
    const target = event.currentTarget.hash
    if (target === route || !event.currentTarget.id) return
    routeOrigins.current.set(JSON.stringify([route || '#home', target]), event.currentTarget.id)
    pendingSource.current = { target, source: route || '#home' }
  }

  const visibleRoute = route === '#notifications' ? '#home' : route
  const [page = 'home', id, tab = 'overview', detail] = visibleRoute.replace(/^#/, '').split('/').filter(Boolean)

  return { route, page, id, tab, detail, heading, rememberLink, returnTo }
}
