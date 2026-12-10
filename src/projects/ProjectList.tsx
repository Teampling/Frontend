import { useRef, useState } from 'react'
import type { RefObject } from 'react'
import { createProject } from '../api/projects'
import { useApiAction } from '../api/useApiAction'
import { useAuth } from '../app/AuthProvider'
import type { Project } from '../data'
import { dateRangeReversed } from '../shared/dates'
import { projectUrl } from '../shared/navigation'
import type { RouteLinkClick } from '../shared/navigation'
import { projectMembers } from '../shared/project'
import { useListState } from '../shared/storage'
import { Empty, PageHeading } from '../shared/ui/Content'
import { DateRangeFields, FormPanel, readFields } from '../shared/ui/FormFields'
import { More, SearchField, searchMatches } from '../shared/ui/ListControls'

export function ProjectRows({ projects: source, limit, onOpen }: {
  projects: Project[]; limit: number; onOpen: RouteLinkClick
}) {
  if (!source.length) return <Empty>참여 중인 프로젝트가 없어요.</Empty>
  return <div className="rows" tabIndex={-1} role="group" aria-label="프로젝트 목록">{source.slice(0, limit).map(item => <div className="project-row" key={item.id}>
    <a id={'project-link-' + item.id} href={projectUrl(item)} onClick={onOpen}><strong className="text-preview">{item.name}</strong>{item.description && <small className="text-preview">{item.description}</small>}<small className="project-meta">{item.member_records && '팀원 ' + projectMembers(item).length + '명'}{item.due && (item.member_records ? ' · ' : '') + '마감 ' + item.due}</small></a>

  </div>)}</div>
}

export function ProjectList({ projects, reload, onOpen, headingRef }: {
  projects: Project[]; reload: () => Promise<void>
  onOpen: RouteLinkClick; headingRef: RefObject<HTMLHeadingElement | null>
}) {
  const action = useApiAction()
  const memberId = useAuth().member?.id ?? ''
  const [projectForm, setProjectForm] = useState(false)
  const addButton = useRef<HTMLButtonElement>(null)
  const searchInput = useRef<HTMLInputElement>(null)
  const [projectLimit, setProjectLimit] = useListState('project-limit-' + memberId, 10)
  const [projectQuery, setProjectQuery] = useListState('project-query-' + memberId, '')
  const filteredProjects = projects.filter(item => searchMatches(projectQuery, item.name, item.description))

  const nextProject = filteredProjects[projectLimit]
  function changeQuery(next: string) {
    setProjectQuery(next)
    setProjectLimit(10)
  }

  function closeForm() {
    if (action.pending) return
    setProjectForm(false)
    addButton.current?.focus()
  }

  return <>
    <PageHeading title="프로젝트" headingRef={headingRef}>
      <button type="button" ref={addButton} className="primary" aria-expanded={projectForm} disabled={action.pending}
        onClick={() => projectForm ? closeForm() : setProjectForm(true)}>프로젝트 만들기</button>
    </PageHeading>
    {projectForm && <FormPanel title="새 프로젝트" onClose={closeForm} closeDisabled={action.pending}><form className="edit-form" onSubmit={event => {
      const field = readFields(event)
      if (dateRangeReversed(field('start'), field('due')) || !field('name')) return
      const name = field('name')
      const detail = field('description')
      const start_date = field('start')
      const end_date = field('due')
      void action.run(async () => {
        const saved = await createProject({ name, detail, start_date, end_date })
        setProjectForm(false)
        location.hash = '#project/' + saved.id + '/overview'
        await reload()
      })
    }}><label>프로젝트명<input autoFocus name="name" required pattern=".*\S.*" title="공백 외의 내용을 입력하세요." /></label><label>소개<textarea name="description" /></label><DateRangeFields required /><p className="status-feedback is-error" role="status">{action.error}</p><div className="actions form-footer"><button className="primary" disabled={action.pending}>{action.pending ? '만드는 중' : '만들기'}</button></div></form></FormPanel>}
    {projects.length > 0 ? <>
      <SearchField inputRef={searchInput} label="프로젝트 검색" placeholder="프로젝트명 또는 소개로 찾기" value={projectQuery} onChange={changeQuery} />
      {filteredProjects.length ? <ProjectRows projects={filteredProjects} limit={projectLimit} onOpen={onOpen} /> : <div className="project-empty">
        <p role="status">검색 결과가 없어요.</p>
        <button type="button" onClick={() => { changeQuery(''); searchInput.current?.focus() }}>검색 초기화</button>
      </div>}
    </> : !projectForm && <Empty>참여 중인 프로젝트가 없어요. 프로젝트를 만들고 팀원을 초대해 보세요.</Empty>}
    {filteredProjects.length > 10 && <More shown={projectLimit} total={filteredProjects.length} label="프로젝트" nextId={nextProject && 'project-link-' + nextProject.id} onMore={() => setProjectLimit(limit => limit + 10)} />}
  </>
}
