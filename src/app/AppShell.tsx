import type { ReactNode } from 'react'
import type { Project } from '../data'
import { NotificationControl } from '../notifications/NotificationControl'
import { useAuth } from './AuthProvider'
import { Avatar } from '../shared/ui/Avatar'

export const navigation = [['home', '홈'], ['projects', '프로젝트'], ['tasks', '할 일'], ['chat', '채팅'], ['account', '내 정보']] as const

export function AppShell({ project, active, route, title, name, photo, children }: {
  project?: Project; active: string; route: string; title: string
  name: string; photo: string; children: ReactNode
}) {
  const { logout } = useAuth()

  function navLinks() {
    return navigation.map(([key, label]) => <a key={key} href={'#' + key} className={active === key ? 'active' : ''} aria-current={active === key ? 'page' : undefined}>{label}</a>)
  }

  return <div className="shell">
    <aside className="sidebar">
      <a className="brand" href="#home"><span className="brand-mark">T</span>팀플링</a>
      <nav aria-label="주 메뉴">{navLinks()}</nav>
    </aside>
    <div className="surface">
      <header className="topbar">
        <a className="mobile-brand" href="#home">팀플링</a>
        <span className="desktop-location">{project ? '프로젝트 / ' + project.name : title}</span>
        <div className="topbar-actions">
          <NotificationControl route={route} />
          <a className="topbar-profile" href="#account" aria-label={name + ' 프로필'} title={name}>
            <Avatar name={name} src={photo} />
            <span className="topbar-profile-name">{name}</span>
          </a>
          <button type="button" className="logout-button" onClick={logout}>로그아웃</button>
        </div>
      </header>
      <main>
        {children}
      </main>
    </div>
    <nav className="mobile-nav" aria-label="모바일 주 메뉴">{navLinks()}</nav>
  </div>
}
