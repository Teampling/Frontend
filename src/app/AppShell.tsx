import type { ReactNode } from 'react'
import type { Project } from '../data'
import { demoNoticeId } from '../longContentDemo'
import { NotificationControl } from '../notifications/NotificationControl'
import { projectUrl } from '../shared/navigation'
import { Avatar } from '../shared/ui/Avatar'

export const navigation = [['home', '홈'], ['projects', '프로젝트'], ['tasks', '할 일'], ['chat', '채팅'], ['account', '내 정보']] as const

export function AppShell({ projects, project, active, route, title, name, photo, children }: {
  projects: Project[]; project?: Project; active: string; route: string; title: string
  name: string; photo: string; children: ReactNode
}) {
  function navLinks() {
    return navigation.map(([key, label]) => <a key={key} href={'#' + key} className={active === key ? 'active' : ''} aria-current={active === key ? 'page' : undefined}>{label}</a>)
  }

  return <div className="shell">
    <aside className="sidebar">
      <a className="brand" href="#home"><span className="brand-mark">T</span>팀플링</a>
      <nav aria-label="주 메뉴">{navLinks()}</nav>
      <div className="sidebar-projects">
        <h2>고정 프로젝트</h2>
        {projects.filter(item => item.favorite).map(item => <a href={projectUrl(item)} key={item.id}><span className="text-preview">{item.name}</span></a>)}
      </div>
    </aside>
    <div className="surface">
      <header className="topbar">
        <a className="mobile-brand" href="#home">팀플링</a>
        <span className="desktop-location">{project ? '프로젝트 / ' + project.name : title}</span>
        <div className="topbar-actions">
          <NotificationControl route={route} showLongDemo={projects.some(item => item.id === 'teampling' && item.notices.some(notice => notice.id === demoNoticeId))} />
          <a className="topbar-profile" href="#account" aria-label={name + ' 프로필'} title={name}>
            <Avatar name={name} src={photo} />
            <span className="topbar-profile-name">{name}</span>
          </a>
        </div>
      </header>
      <main>
        <p className="muted">로컬 미리보기 · 변경 사항은 이 브라우저에만 저장됩니다.</p>
        {children}
      </main>
    </div>
    <nav className="mobile-nav" aria-label="모바일 주 메뉴">{navLinks()}</nav>
  </div>
}
