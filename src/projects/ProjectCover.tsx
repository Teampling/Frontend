import { useEffect } from 'react'
import { useApiAction } from '../api/useApiAction'
import { setFavorite } from '../api/team'
import { useAuth } from '../app/AuthProvider'
import type { Project } from '../data'
import { projectUrl } from '../shared/navigation'
import { readStored } from '../shared/storage'
import { Avatar } from '../shared/ui/Avatar'
import { Banner, themeFor } from '../shared/ui/Banner'
import { Icon } from '../shared/ui/Icon'
import { teamDay } from '../tasks/taskDates'

export function ProjectCover({ project, refresh, compact }: { project: Project; refresh: () => Promise<void>; compact: boolean }) {
  const id = useAuth().member?.id
  const action = useApiAction()
  const leader = id === project.leader_id
  const days = Math.round((Date.parse(project.due) - Date.parse(teamDay())) / 86400000)
  useEffect(() => {
    const key = 'recent-' + id
    const recent = readStored<string[]>(key, [])
    const ids = [project.id, ...(Array.isArray(recent) ? recent : []).filter(item => item !== project.id)].slice(0, 16)
    try { localStorage.setItem('teampling-' + key, JSON.stringify(ids)) } catch { /* Private browsing */ }
  }, [project.id, id])
  return <>
    <div className={'studio-cover' + (compact ? ' compact' : '')} data-banner={themeFor(project)}>
      <Banner project={project} />
      <a className="cover-back" href="#projects"><Icon name="folder" size={16} /> 내 프로젝트</a>
      <div className="cover-title"><h2>{project.name}</h2>
        <button aria-label={project.favorite ? '프로젝트 고정 해제' : '프로젝트 고정'} aria-pressed={project.favorite} disabled={action.pending}
          onClick={() => void action.run(async () => { await setFavorite(project.id, !project.favorite); await refresh() })}><Icon name="star" size={20} /></button>
        {leader && <a href={projectUrl(project, 'settings')} aria-label="프로젝트 설정">설정</a>}
      </div>
      <div className="cover-info">
        <a className="cover-members" href={projectUrl(project, 'members')} aria-label="팀원 보기">
          {project.member_records?.slice(0, 6).map(m => <Avatar key={m.id} name={m.username} src={m.profile_url} />)}
        </a>
        {leader && <a className="cover-invite" href={projectUrl(project, 'members/invite')}><Icon name="addperson" /> 초대</a>}
        {Number.isFinite(days) && <span><Icon name="cal" size={16} /> {project.due} 종료 <b>{days ? `D${days > 0 ? '−' : '+'}${Math.abs(days)}` : 'D-Day'}</b></span>}
      </div>
    </div>
    {action.error && <p role="alert">{action.error}</p>}
  </>
}
