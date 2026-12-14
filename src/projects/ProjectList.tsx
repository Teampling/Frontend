import { useEffect, useRef } from 'react'
import type { RefObject } from 'react'
import { createProject } from '../api/projects'
import { setFavorite } from '../api/team'
import { useApiAction } from '../api/useApiAction'
import { useAuth } from '../app/AuthProvider'
import { replaceWorkspaceRoute } from '../app/useHashRoute'
import type { Project } from '../data'
import { dateRangeReversed } from '../shared/dates'
import { projectUrl } from '../shared/navigation'
import type { RouteLinkClick } from '../shared/navigation'
import { readStored, useListState } from '../shared/storage'
import { rankProjects } from '../shared/studio'
import { Banner } from '../shared/ui/Banner'
import { Empty, PageHeading } from '../shared/ui/Content'
import { DateRangeFields, FormPanel, readFields } from '../shared/ui/FormFields'
import { Icon } from '../shared/ui/Icon'
import { More, SearchField, searchMatches } from '../shared/ui/ListControls'
import { teamDay } from '../tasks/taskDates'
import { BannerPicker } from './BannerPicker'

type ProjectSummary = Project & { next_due?: string | null }

export function projectDeadlineLabel(project: ProjectSummary) {
  const taskDue = project.next_due ? teamDay(project.next_due) : ''
  const due = taskDue && (!project.due || taskDue < project.due) ? taskDue : project.due
  return '다음 마감 ' + (due || '없음')
}

export function ProjectRows({ projects, limit, onOpen, reload }: {
  projects: ProjectSummary[]; limit: number; onOpen: RouteLinkClick; reload?: () => Promise<void>
}) {
  const memberId = useAuth().member?.id
  const pin = useApiAction()
  if (!projects.length) return <Empty>참여 중인 프로젝트가 없어요.</Empty>
  return <div className="team-cards" role="group" aria-label="프로젝트 목록">
    {pin.error && <p className="status-feedback is-error" role="alert">{pin.error}</p>}
    {projects.slice(0, limit).map(item => <article key={item.id} className="team-card">
      <a id={'project-link-' + item.id} href={projectUrl(item)} onClick={onOpen}>
        <span className="team-art"><Banner project={item} /></span>
        <strong className="text-preview">{item.name}</strong>
        <span className="team-meta"><b>{item.leader_id === memberId ? '팀장' : '팀원'}</b>
          {projectDeadlineLabel(item)}
        </span>
      </a>
      {reload && <button className="team-pin" type="button" aria-label={item.name + ' 고정'}
        title={item.favorite ? '고정 해제' : '고정'} aria-pressed={item.favorite} disabled={pin.pending}
        onClick={() => void pin.run(async () => { await setFavorite(item.id, !item.favorite); await reload() })}>
        <Icon name="star" size={19} />
      </button>}
    </article>)}
  </div>
}

export function ProjectList({ projects, reload, onOpen, headingRef }: {
  projects: Project[]; reload: () => Promise<void>
  onOpen: RouteLinkClick; headingRef: RefObject<HTMLHeadingElement | null>
}) {
  const action = useApiAction()
  const memberId = useAuth().member?.id ?? ''
  const creating = location.hash === '#projects/new'
  const nameInput = useRef<HTMLInputElement>(null)
  const searchInput = useRef<HTMLInputElement>(null)
  const [limit, setLimit] = useListState('project-limit-' + memberId, 10)
  const [query, setQuery] = useListState('project-query-' + memberId, '')
  const recent = readStored<string[]>('recent-' + memberId, [])
  const matches = rankProjects(projects.filter(item => searchMatches(query, item.name, item.description)), Array.isArray(recent) ? recent : [])
  useEffect(() => { if (creating) nameInput.current?.focus() }, [creating])
  function changeQuery(value: string) { setQuery(value); setLimit(10) }

  return <div className="team-directory">
    <PageHeading title="프로젝트" headingRef={headingRef}>
      {!creating && <a className="team-cta" id="new-project" href="#projects/new" onClick={onOpen}>
        <Icon name="plus" />프로젝트 만들기
      </a>}
    </PageHeading>
    {creating ? <FormPanel title="새 프로젝트" onClose={() => { location.hash = '#projects' }} closeDisabled={action.pending}>
      <form className="edit-form" onSubmit={event => {
        const field = readFields(event)
        const name = field('name')
        const start_date = field('start')
        const end_date = field('due')
        if (!name || dateRangeReversed(start_date, end_date)) return
        void action.run(async () => {
          const saved = await createProject({ name, detail: field('description'), start_date, end_date, banner: field('banner') })
          if (location.hash === '#projects/new') replaceWorkspaceRoute('#project/' + saved.id + '/overview')
          await reload()
        })
      }}>
        <label>프로젝트명<input ref={nameInput} name="name" required pattern=".*\S.*" title="공백 외의 내용을 입력하세요." /></label>
        <label>소개<textarea name="description" placeholder="어떤 프로젝트인가요? (선택)" /></label>
        <DateRangeFields required />
        <BannerPicker />
        {action.error && <p className="status-feedback is-error" role="alert">{action.error}</p>}
        <div className="actions form-footer"><button className="primary" disabled={action.pending}>{action.pending ? '만드는 중' : '만들기'}</button></div>
      </form>
    </FormPanel> : projects.length ? <>
      <SearchField inputRef={searchInput} label="프로젝트 검색" placeholder="프로젝트명 또는 소개로 찾기" value={query} onChange={changeQuery} />
      {matches.length ? <ProjectRows projects={matches} limit={limit} onOpen={onOpen} reload={reload} /> : <div className="project-empty">
        <p role="status">검색 결과가 없어요.</p>
        <button type="button" onClick={() => { changeQuery(''); searchInput.current?.focus() }}>검색 초기화</button>
      </div>}
      {matches.length > 10 && <More shown={limit} total={matches.length} label="프로젝트" nextId={matches[limit] && 'project-link-' + matches[limit].id} onMore={() => setLimit(count => count + 10)} />}
    </> : <Empty>참여 중인 프로젝트가 없어요. 프로젝트를 만들고 팀원을 초대해 보세요.</Empty>}
  </div>
}
