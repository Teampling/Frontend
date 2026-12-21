import { CoordinationPanel } from '../coordination/CoordinationPanel'
import { Portfolio } from '../coordination/Portfolio'
import { portfolioText } from '../coordination/evidence'
import type { Project } from '../data'
import { Icon } from '../shared/ui/Icon'

export type PortfolioProps = {
  projects?: Project[]; projectId?: string; focusId?: string; reload?: () => Promise<void>
}

function projectPeriod(project: Project) {
  const start = project.start_date?.replaceAll('-', '.')
  const end = (project.end_date || project.due)?.replaceAll('-', '.')
  if (start && end) return `${start} – ${end}`
  return start ? `시작 ${start}` : end ? `마감 ${end}` : ''
}

export function ProfilePortfolio({ projects = [], projectId, memberId, focusId, reload = async () => {} }:
  PortfolioProps & { memberId: string }) {
  const project = projects.find(item => item.id === projectId)
  return <section className="profile-portfolio" aria-labelledby="portfolio-title">
    <nav aria-label="포트폴리오 탐색">
      <a href="#account"><Icon name="back" />내 정보</a>
      {project && <a href="#account/portfolio">다른 프로젝트 선택</a>}
    </nav>
    <header>
      <h2 id="portfolio-title">포트폴리오 만들기</h2>
      {project ? <p><strong>{portfolioText(project.name) || '프로젝트'}</strong> {projectPeriod(project)}</p> :
        <p>프로젝트를 선택하고 내가 맡은 역할과 기여를 한 편의 포트폴리오로 정리해 보세요.</p>}
    </header>
    {project ? <CoordinationPanel key={`${project.id}:${memberId}`} projectId={project.id} reload={reload} focusId={focusId}>
      {props => <Portfolio {...props} projectName={project.name} projectId={project.id} memberId={memberId}
        period={projectPeriod(project)} description={project.description}
        projectRole={project.leader_id ? project.leader_id === memberId ? '팀장' : '팀원' : undefined} />}
    </CoordinationPanel> : <>
      {projectId && <p role="alert">프로젝트를 찾을 수 없어요. 삭제됐거나 참여가 끝났을 수 있어요.</p>}
      {projects.length ? <ul aria-label="프로젝트 선택">{projects.map(item => <li key={item.id}>
        <a href={`#account/portfolio/${encodeURIComponent(item.id)}`}>
          <span><strong>{item.name}</strong><small>{projectPeriod(item)}</small></span><Icon name="arrow" />
        </a>
      </li>)}</ul> : <p>아직 참여한 프로젝트가 없어요. <a href="#projects">프로젝트 보기</a></p>}
    </>}
  </section>
}
