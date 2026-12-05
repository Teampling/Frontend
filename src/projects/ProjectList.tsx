import { useState } from 'react'
import type { RefObject } from 'react'
import { currentMemberId, localId as uid } from '../data'
import type { Project } from '../data'
import { dateRangeReversed } from '../shared/dates'
import { projectUrl } from '../shared/navigation'
import type { RouteLinkClick } from '../shared/navigation'
import { projectMembers } from '../shared/project'
import type { UpdateProject } from '../shared/project'
import { useListState } from '../shared/storage'
import { Empty, PageHeading } from '../shared/ui/Content'
import { DateRangeFields, FormPanel, readFields } from '../shared/ui/FormFields'
import { More, SearchField, searchMatches } from '../shared/ui/ListControls'

function PinIcon() {
  return <svg width="18" height="18" viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round">
    <path className="pin-shape" d="m15 3 6 6-3 1-3 3v3l-1 1-7-7 1-1h3l3-3z" />
    <path d="m10 14-6 6" />
  </svg>
}

export function ProjectRows({ projects: source, limit, update, onOpen }: {
  projects: Project[]; limit: number; update: UpdateProject; onOpen: RouteLinkClick
}) {
  if (!source.length) return <Empty>참여 중인 프로젝트가 없어요.</Empty>
  return <div className="rows" tabIndex={-1} role="group" aria-label="프로젝트 목록">{[...source].sort((a, b) => Number(b.favorite) - Number(a.favorite)).slice(0, limit).map(item => <div className="project-row" key={item.id}>
    <a id={'project-link-' + item.id} href={projectUrl(item)} onClick={onOpen}><strong className="text-preview">{item.name}</strong>{item.description && <small className="text-preview">{item.description}</small>}<small className="project-meta">팀원 {projectMembers(item).length}명{item.due && ' · 마감 ' + item.due}</small></a>
    <button className="pin-button" type="button" title={item.favorite ? '이 브라우저에서 고정 해제' : '이 브라우저에 고정'}
      aria-label={item.name + ' 고정'} aria-pressed={item.favorite} onClick={event => {
        const pin = event.currentTarget
        const list = pin.closest<HTMLElement>('.rows')
        update(item.id, value => ({ ...value, favorite: !value.favorite }))
        requestAnimationFrame(() => {
          if (document.activeElement === document.body) (pin.isConnected ? pin : list)?.focus({ preventScroll: true })
        })
      }}><PinIcon /></button>
  </div>)}</div>
}

export function ProjectList({ projects, name, update, addProject, onOpen, headingRef }: {
  projects: Project[]; name: string; update: UpdateProject; addProject: (project: Project) => boolean
  onOpen: RouteLinkClick; headingRef: RefObject<HTMLHeadingElement | null>
}) {
  const [projectForm, setProjectForm] = useState(false)
  const [projectLimit, setProjectLimit] = useListState('project-limit', 10)
  const [projectQuery, setProjectQuery] = useListState('project-query', '')
  const filteredProjects = projects.filter(item => searchMatches(projectQuery, item.name, item.description))
    .sort((a, b) => Number(b.favorite) - Number(a.favorite))
  const nextProject = filteredProjects[projectLimit]
  return <>
    <PageHeading title="프로젝트" headingRef={headingRef}>
      <button className="primary" onClick={() => setProjectForm(!projectForm)}>프로젝트 만들기</button>
    </PageHeading>
    {projectForm && <FormPanel title="새 프로젝트" onClose={() => setProjectForm(false)}><form className="edit-form" onSubmit={event => {
      const field = readFields(event)
      if (dateRangeReversed(field('start'), field('due')) || !field('name')) return
      const item: Project = { id: uid(), name: field('name'), description: field('description'), detail: field('description'), start_date: field('start'), end_date: field('due'), due: field('due'), favorite: false, leader_id: currentMemberId, member_records: [{ id: currentMemberId, username: name }], members: [name], invitations: [], tasks: [], notices: [], rooms: [{ id: 'general', type: 'group', name: '전체 대화', member_ids: [currentMemberId], messages: [] }] }
      if (!addProject(item)) return
      location.hash = projectUrl(item)
    }}><label>프로젝트명<input name="name" required pattern=".*\S.*" title="공백 외의 내용을 입력하세요." /></label><label>소개<textarea name="description" /></label><DateRangeFields required /><div className="actions form-footer"><button className="primary">만들기</button></div></form></FormPanel>}
    <SearchField label="프로젝트 검색" placeholder="프로젝트명 또는 소개로 찾기" value={projectQuery} onChange={next => { setProjectQuery(next); setProjectLimit(10) }} />
    {filteredProjects.length ? <ProjectRows projects={filteredProjects} limit={projectLimit} update={update} onOpen={onOpen} /> : <Empty>{projectQuery.trim() ? '검색 결과가 없어요.' : '참여 중인 프로젝트가 없어요.'}</Empty>}
    {filteredProjects.length > 10 && <More shown={projectLimit} total={filteredProjects.length} label="프로젝트" nextId={nextProject && 'project-link-' + nextProject.id} onMore={() => setProjectLimit(limit => limit + 10)} />}
  </>
}
