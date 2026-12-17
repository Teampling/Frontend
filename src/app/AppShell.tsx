import { useCallback, useEffect, useRef, useState, type ReactNode } from 'react'
import type { Project } from '../data'
import { NotificationControl } from '../notifications/NotificationControl'
import { projectUrl } from '../shared/navigation'
import { readStored } from '../shared/storage'
import { rankProjects } from '../shared/studio'
import { Avatar } from '../shared/ui/Avatar'
import { Brand, Icon } from '../shared/ui/Icon'
import { searchMatches } from '../shared/ui/ListControls'
import { useAuth } from './AuthProvider'
import { PublicGuide } from './PublicGuide'
import { WorkspaceProjects } from './workspaceProjects'

export const navigation = [['home', '홈', 'home'], ['projects', '프로젝트', 'grid'], ['tasks', '내 할 일', 'task'], ['chat', '채팅', 'chat'], ['account', '내 정보', 'more']] as const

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
  const [query, setQuery] = useState('')
  const storageKey = 'recent-' + memberId
  const [recent, setRecent] = useState(() => readStored<unknown>(storageKey, []))
  const groups = groupProjectMatches(projects, recent, query)
  const mac = /^Mac/.test(globalThis.navigator?.platform ?? '')

  const openPicker = useCallback(() => {
    const picker = dialog.current
    if (!picker) return
    if (!picker.open) {
      setRecent(readStored<unknown>(storageKey, []))
      setQuery('')
      if (document.activeElement === document.body) trigger.current?.focus()
      picker.showModal()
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
        !document.querySelector('dialog[open]:not(.jump), .st-editor')
      if (!command && !quickFocus) return
      e.preventDefault()
      openPicker()
    }
    window.addEventListener('keydown', open)
    return () => window.removeEventListener('keydown', open)
  }, [openPicker])
  return <>
    <button type="button" className="jump-trigger" ref={trigger} onClick={openPicker}
      aria-label="프로젝트 검색" aria-haspopup="dialog" aria-keyshortcuts="Control+K Meta+K F"><Icon name="search" /><span>프로젝트 검색</span><kbd aria-hidden="true">{mac ? 'Cmd+K' : 'Ctrl+K'}</kbd></button>
    <dialog className="jump" ref={dialog} aria-label="프로젝트 검색" onKeyDown={event => {
      if (event.key !== 'Escape' || event.nativeEvent.isComposing) return
      event.preventDefault()
      event.currentTarget.close()
    }}>
      <div className="jump-search"><input ref={input} type="search" aria-label="프로젝트명 또는 소개" placeholder="프로젝트명 또는 소개로 찾기" value={query} onChange={e => setQuery(e.target.value)} />
        <button type="button" onClick={() => dialog.current?.close()}>닫기</button></div>
      {groups.map(group => <section key={group.label} className="jump-group" aria-label={group.label}>
        <h2>{group.label}</h2>
        <ul>{group.projects.map(project => <li key={project.id}>
          <a href={projectUrl(project)} onClick={() => dialog.current?.close()}>{project.name}{project.description && <small> · {project.description}</small>}</a>
        </li>)}</ul>
      </section>)}
      {!groups.length && <p role="status">일치하는 프로젝트가 없어요.</p>}
    </dialog>
  </>
}

export function AppShell({ projects, active, route, name, photo, children, onProjectRemoved, onReconcileProjects }: {
  projects: Project[]; active: string; route: string; name: string; photo: string; children: ReactNode
  onProjectRemoved?: (id: string) => Promise<void>
  onReconcileProjects?: () => void
}) {
  const main = useRef<HTMLElement>(null)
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
        <a className="topbar-profile" href="#account" aria-label={name + '님 내 정보'} aria-current={active === 'account' ? 'page' : undefined} title={name}>
          <Avatar name={name} src={photo} /><span className="topbar-profile-name">내 정보</span>
        </a>
      </div>
    </header>
    <main ref={main} tabIndex={-1}>
      <WorkspaceProjects.Provider value={projects}>{children}</WorkspaceProjects.Provider>
    </main>
    <footer className="workspace-footer">
      <span>팀플링</span>
      <PublicGuide showExample={false} />
      <button type="button" onClick={() => {
        main.current?.focus({ preventScroll: true })
        window.scrollTo({ top: 0, behavior: 'instant' })
      }}>맨 위로</button>
    </footer>
    <nav className="mobile-nav" aria-label="모바일 주 메뉴">{links(true)}</nav>
  </div>
}
