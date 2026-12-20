import { useLayoutEffect, useRef, useState } from 'react'
import type { MouseEvent } from 'react'

type RouteEntry = {
  index: number
  hash: string
  scroll: number
  focusId?: string
  taskListMember?: string
  origin?: RouteEntry
}

let profileIsDirty: (() => boolean) | undefined
let leavingPortfolio: ((hash: string) => boolean) | undefined

export function registerProfileNavigationGuard(isDirty: () => boolean) {
  profileIsDirty = isDirty
  return () => { if (profileIsDirty === isDirty) profileIsDirty = undefined }
}

// Focus changes keep the same editor. All other exits share the router's history rollback.
export function registerPortfolioNavigationGuard() {
  const project = location.hash.split('/').slice(0, 3).join('/')
  const leaves = (hash: string) => hash !== project && !hash.startsWith(project + '/')
  leavingPortfolio = leaves
  return () => { if (leavingPortfolio === leaves) leavingPortfolio = undefined }
}

function readEntry(): RouteEntry | undefined {
  const entry = history.state?.teamplingRoute as RouteEntry | undefined
  return entry?.hash === location.hash ? entry : undefined
}

export function replaceWorkspaceRoute(target: string) {
  const previous = readEntry()
  const hash = new URL(target, location.href).hash
  const entry: RouteEntry = { index: previous?.index ?? 0, hash, scroll: 0, origin: previous?.origin }
  history.replaceState({ teamplingRoute: entry }, '', target)
  window.dispatchEvent(new Event('hashchange'))
}

function saveEntry(entry: RouteEntry) {
  const taskList = entry.taskListMember === undefined ? {} : { taskListMember: entry.taskListMember }
  history.replaceState({ ...history.state, ...taskList, teamplingRoute: entry }, '')
}

function routeHash(entry: RouteEntry) {
  return entry.hash || '#home'
}

function accountTab(hash: string) {
  return hash === '#account' || hash === '#account/settings'
}

function siblingDetail(from: string, to: string) {
  if (accountTab(from) && accountTab(to)) return true
  const group = (hash: string) => /^#project\/[^/]+\/(?:rooms|work)\/(?!member-)[^/]+$/.test(hash)
    ? hash.slice(0, hash.lastIndexOf('/')) : undefined
  return Boolean(group(from) && group(from) === group(to))
}

export function useHashRoute() {
  const [entry, setEntry] = useState<RouteEntry>(() => readEntry() ?? { index: 0, hash: location.hash, scroll: window.scrollY })
  const current = useRef(entry)
  const heading = useRef<HTMLHeadingElement>(null)
  const linkTarget = useRef<string>(undefined)
  const returning = useRef(false)

  useLayoutEffect(() => {
    const previousScrollRestoration = history.scrollRestoration
    history.scrollRestoration = 'manual'
    saveEntry(current.current)
    let rollback = false
    let scrollTimer: number | undefined

    function saveScroll() {
      window.clearTimeout(scrollTimer)
      if (rollback || returning.current || readEntry()?.index !== current.current.index) return
      if (current.current.scroll === window.scrollY) return
      current.current = { ...current.current, scroll: window.scrollY }
      saveEntry(current.current)
    }

    function onScroll() {
      window.clearTimeout(scrollTimer)
      scrollTimer = window.setTimeout(saveScroll, 150)
    }

    function onRoute() {
      const from = current.current
      const hash = location.hash
      const state = readEntry()
      if (rollback) {
        if (state?.index === from.index) rollback = false
        return
      }
      if (state?.index === from.index && hash === from.hash) return
      window.clearTimeout(scrollTimer)
      const openedLink = linkTarget.current === hash
      linkTarget.current = undefined
      const explicitReturn = from.origin && hash === routeHash(from.origin) ? from.origin : undefined
      const roomList = /^#project\/([^/]+)\/rooms\/([^/]+)$/.exec(from.hash)
      const roomFocus = roomList && hash === `#project/${roomList[1]}/rooms` ? `project-room-${roomList[1]}/${roomList[2]}` : undefined
      const tracksOrigin = openedLink || accountTab(hash) || /^#project\/[^/]+\/rooms\/[^/]+$/.test(hash)
      const origin = siblingDetail(from.hash, hash) ? from.origin : tracksOrigin ? from : undefined
      const next = state ?? {
        index: from.index + 1,
        hash,
        scroll: explicitReturn?.scroll ?? 0,
        focusId: explicitReturn?.focusId ?? roomFocus,
        taskListMember: explicitReturn?.taskListMember,
        origin: explicitReturn ? explicitReturn.origin : origin,
      }
      if (!state) saveEntry(next)
      const prompt = accountTab(from.hash) && hash !== from.hash && profileIsDirty?.()
        ? '저장하지 않은 변경 사항을 버릴까요?'
        : leavingPortfolio?.(hash) ? '작성 중인 포트폴리오를 버리고 이동할까요?' : undefined
      if (prompt && !confirm(prompt)) {
        rollback = true
        history.go(from.index - next.index)
        return
      }
      current.current = next
      setEntry(next)
    }

    window.addEventListener('scroll', onScroll, { passive: true })
    window.addEventListener('scrollend', saveScroll)
    window.addEventListener('popstate', onRoute)
    window.addEventListener('hashchange', onRoute)
    return () => {
      window.clearTimeout(scrollTimer)
      window.removeEventListener('scroll', onScroll)
      window.removeEventListener('scrollend', saveScroll)
      window.removeEventListener('popstate', onRoute)
      window.removeEventListener('hashchange', onRoute)
      history.scrollRestoration = previousScrollRestoration
    }
  }, [])

  const rendered = useRef(entry)
  useLayoutEffect(() => {
    if (rendered.current === entry) return
    rendered.current = entry
    const { hash, scroll, focusId } = entry
    const fallback = heading.current
    const observer = new MutationObserver(restore)
    const inputEvents = ['pointerdown', 'keydown', 'wheel', 'touchstart']
    let focusPending = Boolean(focusId)
    let scrollPending = true
    returning.current = true

    function stop() {
      observer.disconnect()
      inputEvents.forEach(type => window.removeEventListener(type, stop))
      returning.current = false
    }

    function restore() {
      if (location.hash !== hash) return
      if (scrollPending) {
        window.scrollTo({ top: scroll, behavior: 'instant' })
        scrollPending = window.scrollY < scroll
      }
      if (focusPending && focusId) {
        const row = document.getElementById(focusId)
        if (row?.getClientRects().length) {
          if (document.activeElement === fallback || document.activeElement === document.body) row.focus({ preventScroll: true })
          focusPending = false
        }
      }
      if (!scrollPending && !focusPending) stop()
    }

    fallback?.focus({ preventScroll: true })
    observer.observe(document.body, { childList: true, subtree: true, attributes: true, attributeFilter: ['class', 'hidden', 'data-active'] })
    inputEvents.forEach(type => window.addEventListener(type, stop, { passive: true }))
    restore()
    return stop
  }, [entry])

  function rememberLink(event: MouseEvent<HTMLAnchorElement>) {
    if (event.defaultPrevented || event.button !== 0 || event.altKey || event.ctrlKey || event.metaKey || event.shiftKey) return
    const { hash: target, id } = event.currentTarget
    if (!target || target === current.current.hash || !id) return
    linkTarget.current = target
    current.current = {
      ...current.current,
      scroll: window.scrollY,
      focusId: id,
      taskListMember: history.state?.taskListMember,
    }
    saveEntry(current.current)
  }

  const route = entry.hash
  const visibleRoute = route === '#notifications' ? '#home' : route
  const [page = 'home', id, tab = 'overview', detail, subdetail] = visibleRoute.replace(/^#/, '').split('/').filter(Boolean)

  return { route, page, id, tab, detail, subdetail, heading, rememberLink, returnTo: entry.origin && routeHash(entry.origin) }
}