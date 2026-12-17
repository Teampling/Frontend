import { CoordinationPanel } from '../coordination/CoordinationPanel'
import { Portfolio } from '../coordination/Portfolio'
import type { Project } from '../data'

export type PortfolioProps = {
  projects?: Project[]; projectId?: string; focusId?: string; reload?: () => Promise<void>
}

export function ProfilePortfolio({ projects = [], projectId, memberId, focusId, reload = async () => {} }:
  PortfolioProps & { memberId: string }) {
  const project = projects.find(item => item.id === projectId)
  return <section className="profile-portfolio" aria-label="기여 포트폴리오">
    <nav aria-label="포트폴리오 탐색">
      <a href="#account">내 정보</a>
      {project && <a href="#account/portfolio">다른 프로젝트 선택</a>}
    </nav>
    {project ? <>
      <h2>{project.name}</h2>
      <CoordinationPanel key={`${project.id}:${memberId}`} projectId={project.id} reload={reload} focusId={focusId}>
        {props => <Portfolio {...props} projectName={project.name} memberId={memberId} />}
      </CoordinationPanel>
    </> : <>
      <h2>기여 포트폴리오</h2>
      {projectId && <p role="alert">프로젝트를 찾을 수 없어요. 삭제됐거나 참여가 끝났을 수 있어요.</p>}
      {projects.length ? <>
        <p>프로젝트를 선택하고 내가 한 일을 모아 PDF로 저장해 보세요.</p>
        <ul aria-label="프로젝트 선택">{projects.map(item => <li key={item.id}>
          <a href={`#account/portfolio/${encodeURIComponent(item.id)}`}>{item.name}</a>
        </li>)}</ul>
      </> : <p>아직 참여한 프로젝트가 없어요. <a href="#projects">프로젝트 보기</a></p>}
    </>}
  </section>
}
