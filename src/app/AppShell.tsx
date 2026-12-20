import { useCallback, useEffect, useRef, useState, type ReactNode } from 'react'
import type { Project } from '../data'
import { NotificationControl } from '../notifications/NotificationControl'
import { projectUrl } from '../shared/navigation'
import { readStored } from '../shared/storage'
import { rankProjects } from '../shared/studio'
import { Brand, Icon } from '../shared/ui/Icon'
import { searchMatches } from '../shared/ui/ListControls'
import { useAuth } from './AuthProvider'
import { WorkspaceFooter } from './WorkspaceFooter'
import { WorkspaceProjects } from './workspaceProjects'
import './project-picker.css'

export const navigation = [['home', '홈', 'home'], ['projects', '프로젝트', 'grid'], ['tasks', '내 할 일', 'task'], ['chat', '채팅', 'chat'], ['account', '내 정보', 'person']] as const

export function groupProjectMatches(projects: Project[], recent: unknown, query: string) {
  const ids = Array.isArray(recent) ? recent : []
  const recentlyVisited = new Set(ids)
  const ranked = rankProjects(projects.filter(project => searchMatches(query, project.name, project.description ?? '')), ids)
  const pinned: Project[] = []
  const visited: Project[] = []
  const other: Project[] = []
  for (const project of ranked) {
    if (project.favorite) pinned.push(project)
    else if (recentlyVisited.has(project.id)) visited.push(project)
    else other.push(project)
  }
  return [
    { label: '고정 프로젝트', projects: pinned },
    { label: '최근 프로젝트', projects: visited },
    { label: '다른 프로젝트', projects: other },
  ].filter(group => group.projects.length > 0)
}

function Jump({ projects, route, memberId }: { projects: Project[]; route: string; memberId: string }) {
  const dialog = useRef<HTMLDialogElement>(null)
  const trigger = useRef<HTMLButtonElement>(null)
  const input = useRef<HTMLInputElement>(null)
  const results = useRef<HTMLDivElement>(null)
  const [query, setQuery] = useState('')
  const storageKey = 'recent-' + memberId
  const [recent, setRecent] = useState(() => readStored<unknown>(storageKey, []))
  const groups = groupProjectMatches(projects, recent, query)
  const shortcut = /^Mac/.test(globalThis.navigator?.platform ?? '') ? 'Cmd+K' : 'Ctrl+K'

  const openPicker = useCallback(() => {
    const picker = dialog.current
    if (!picker) return
    if (!picker.open) {
      setRecent(readStored<unknown>(storageKey, []))
      setQuery('')
      if (document.activeElement === document.body) trigger.current?.focus()
      picker.showModal()
      results.current?.scrollTo(0, 0)
    }
    input.current?.focus()
  }, [storageKey])

  useEffect(() => { dialog.current?.close() }, [route])
  useEffect(() => {
    function open(e: KeyboardEvent) {
      if (e.isComposing || e.defaultPrevented || e.altKey || e.shiftKey) return
      const key = e.key.toLowerCase()
      const command = (e.ctrlKey || e.metaKey) && key === 'k'
      const editable = e.target instanceof HTMLElement &&
        (e.target.isContentEditable || e.target.closest('input, textarea, select, [role="textbox"]'))
      const quickFocus = key === 'f' && !e.ctrlKey && !e.metaKey && !editable &&
        !document.querySelector('.st-editor')
      if ((!command && !quickFocus) || document.querySelector('dialog[open]:not(.jump)')) return
      e.preventDefault()
      openPicker()
    }
    window.addEventListener('keydown', open)
    return () => window.removeEventListener('keydown', open)
  }, [openPicker])
  return <>
    <button type="button" className="jump-trigger" ref={trigger} onClick={openPicker}
      title={'프로젝트 검색 (' + shortcut + ')'} aria-label="프로젝트 검색" aria-haspopup="dialog" aria-keyshortcuts="Control+K Meta+K F">
      <Icon name="search" size={22} />
    </button>
    <dialog className="jump" ref={dialog} aria-label="프로젝트 검색" onKeyDown={event => {
      if (event.nativeEvent.isComposing || event.defaultPrevented) return
      const picker = event.currentTarget
      if (event.key === 'Escape') {
        event.preventDefault()
        picker.close()
        return
      }
      if (event.altKey || event.ctrlKey || event.metaKey || event.shiftKey) return
      if (event.key === 'Enter' && event.target === input.current) {
        event.preventDefault()
        picker.querySelector<HTMLAnchorElement>('.jump-group a')?.click()
        return
      }
      if (event.key !== 'ArrowDown' && event.key !== 'ArrowUp') return
      const targets = [...picker.querySelectorAll<HTMLElement>('input, .jump-group a')]
      const current = targets.findIndex(target => target === event.target)
      if (current < 0 || targets.length < 2) return
      event.preventDefault()
      const step = event.key === 'ArrowDown' ? 1 : -1
      targets[(current + step + targets.length) % targets.length].focus()
    }}>
      <div className="jump-heading">
        <h2>프로젝트 검색</h2>
        <button type="button" aria-label="닫기" onClick={() => dialog.current?.close()}><Icon name="close" size={20} /></button>
      </div>
      <label className="jump-search">
        <Icon name="search" size={20} />
        <input ref={input} type="search" aria-label="프로젝트명 또는 소개" placeholder="프로젝트명 또는 소개로 찾기"
          value={query} onChange={event => {
            setQuery(event.target.value)
            results.current?.scrollTo(0, 0)
          }} />
      </label>
      <div className="jump-results" ref={results}>
        {groups.map(group => <section key={group.label} className="jump-group" aria-label={group.label}>
          <h3>{group.label}</h3>
          <ul>{group.projects.map(project => <li key={project.id}>
            <a href={projectUrl(project)} onClick={() => dialog.current?.close()}>
              <span><strong>{project.name}</strong>{project.description && <small>{project.description}</small>}</span>
              <Icon name="right" size={16} />
            </a>
          </li>)}</ul>
        </section>)}
        {!groups.length && <p role="status">일치하는 프로젝트가 없어요.</p>}
      </div>
      <div className="jump-keys" aria-hidden="true">
        <span><kbd>{shortcut}</kbd> 검색</span><span><kbd>↑</kbd> <kbd>↓</kbd> 이동</span><span><kbd>Enter</kbd> 열기</span><span><kbd>Esc</kbd> 닫기</span>
      </div>
    </dialog>
  </>
}

export function AppShell({ projects, active, route, name, photo, children, onProjectRemoved, onReconcileProjects }: {
  projects: Project[]; active: string; route: string; name: string; photo: string; children: ReactNode
  onProjectRemoved?: (id: string) => Promise<void>
  onReconcileProjects?: () => void
}) {
  const main = useRef<HTMLElement>(null)
  const [failedPhoto, setFailedPhoto] = useState<string>()
  const memberId = useAuth().member?.id ?? ''
  function links(mobile = false) {
    return navigation.filter(([key]) => mobile || key !== 'account').map(([key, label, icon]) =>
      <a key={key} href={key === 'tasks' ? '#tasks/all' : '#' + key} className={active === key ? 'active' : ''} aria-current={active === key ? 'page' : undefined}>
        {mobile && <Icon name={icon} size={21} />}{label}
      </a>)
  }
  return <div className="shell studio" data-area={active}>
    <button type="button" className="skip-link" onClick={() => main.current?.focus()}>본문 바로가기</button>
    <header className="topbar">
      <a href="#home"><Brand /></a>
      <nav className="studio-nav" aria-label="주 메뉴">{links()}</nav>
      <div className="topbar-actions">
        <Jump key={memberId} projects={projects} route={route} memberId={memberId} />
        <NotificationControl route={route} projects={projects} onProjectRemoved={onProjectRemoved} onReconcileProjects={onReconcileProjects} />
        <a className="topbar-profile" href="#account" aria-label={name + '님 내 정보'} aria-current={active === 'account' ? 'page' : undefined} title={name + '님 내 정보'}>
          {photo && photo !== failedPhoto
            ? <img src={photo} alt="" width="32" height="32" onError={() => setFailedPhoto(photo)} />
            : <Icon name="person" size={22} />}
        </a>
      </div>
    </header>
    <main ref={main} tabIndex={-1}>
      <WorkspaceProjects.Provider value={projects}>{children}</WorkspaceProjects.Provider>
    </main>
    <WorkspaceFooter onTop={() => {
      main.current?.focus({ preventScroll: true })
      window.scrollTo({ top: 0, behavior: 'instant' })
    }} />
    <nav className="mobile-nav" aria-label="모바일 주 메뉴">{links(true)}</nav>
  </div>
}
