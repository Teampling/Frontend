import { useEffect, useRef, useState } from 'react'
import type { RefObject } from 'react'
import { createProject, saveCover } from '../api/projects'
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
import { projectDeadlineLabel, projectNextDeadline } from './projectDeadline'
import { BannerPicker } from './BannerPicker'

export function ProjectRows({ projects, limit, onOpen, reload }: {
  projects: Project[]; limit: number; onOpen: RouteLinkClick; reload?: () => Promise<void>
}) {
  const memberId = useAuth().member?.id
  const pin = useApiAction()
  if (!projects.length) return <Empty action={<a href="#projects/new">새 프로젝트 만들기</a>}>참여 중인 프로젝트가 없어요.</Empty>
  return <div className="team-cards" role="group" aria-label="프로젝트 목록">
    {pin.error && <p className="status-feedback is-error" role="alert">{pin.error}</p>}
    {projects.slice(0, limit).map(item => <article key={item.id} className="team-card">
      <a id={'project-link-' + item.id} href={projectUrl(item)} onClick={onOpen}>
        <span className="team-art"><Banner project={item} /></span>
        <strong className="text-preview">{item.name}</strong>
        {item.description && <span className="team-description text-preview">{item.description}</span>}
        <span className="team-meta"><b>{item.leader_id === memberId ? '팀장' : '팀원'}</b>
          {projectDeadlineLabel(item)}
        </span>
      </a>
      {reload && <button className="team-pin" type="button" aria-label={item.name + (item.favorite ? ' 고정 해제' : ' 고정하기')}
        title={item.favorite ? '고정 해제' : '고정하기'} aria-pressed={item.favorite} disabled={pin.pending}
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
  const [cover, setCover] = useState<File>()
  const [createdId, setCreatedId] = useState<string>()
  const memberId = useAuth().member?.id ?? ''
  const creating = location.hash === '#projects/new'
  const nameInput = useRef<HTMLInputElement>(null)
  const searchInput = useRef<HTMLInputElement>(null)
  const [limit, setLimit] = useListState('project-limit-' + memberId, 10)
  const [query, setQuery] = useListState('project-query-' + memberId, '')
  const [sort, setSort] = useListState<'recommended' | 'name' | 'deadline'>('project-sort-' + memberId, 'recommended')
  const recent = readStored<string[]>('recent-' + memberId, [])
  const ranked = rankProjects(projects.filter(item => searchMatches(query, item.name, item.description)), Array.isArray(recent) ? recent : [])
  const matches = sort === 'name' ? [...ranked].sort((a, b) => a.name.localeCompare(b.name, 'ko-KR'))
    : sort === 'deadline' ? [...ranked].sort((a, b) =>
      (projectNextDeadline(a)?.date ?? '9999-12-31').localeCompare(projectNextDeadline(b)?.date ?? '9999-12-31'))
    : ranked
  useEffect(() => {
    if (creating) nameInput.current?.focus()
    else { setCover(undefined); setCreatedId(undefined) }
  }, [creating])
  async function openCreated(id: string) {
    if (location.hash === '#projects/new') replaceWorkspaceRoute('#project/' + id + '/overview')
    await reload()
  }
  function changeQuery(value: string) { setQuery(value); setLimit(10) }

  return <div className="team-directory">
    <PageHeading title="프로젝트" headingRef={headingRef}>
      {!creating && <a className="team-cta" id="new-project" href="#projects/new" onClick={onOpen}>
        <Icon name="plus" />프로젝트 만들기
      </a>}
    </PageHeading>
    {creating ? <FormPanel title="새 프로젝트" onClose={() => { location.hash = '#projects' }} closeDisabled={action.pending}>
      {createdId ? <section className="cover-retry">
        <p role="status">프로젝트를 만들었어요. 표지 사진만 다시 저장해 주세요.</p>
        {action.error && <p role="alert">{action.error}</p>}
        {cover && <button disabled={action.pending} onClick={() => void action.run(async () => {
          await saveCover(createdId, cover)
          await openCreated(createdId)
        })}>사진 다시 저장</button>}
        <button disabled={action.pending} onClick={() => void action.run(() => openCreated(createdId))}>사진 없이 프로젝트 열기</button>
      </section> : <form className="edit-form" onSubmit={event => {
        const field = readFields(event)
        const name = field('name')
        const start_date = field('start')
        const end_date = field('due')
        if (!name || dateRangeReversed(start_date, end_date)) return
        void action.run(async () => {
          const saved = await createProject({ name, detail: field('description'), start_date, end_date, banner: field('banner') })
          if (cover) {
            try { await saveCover(saved.id, cover) }
            catch (error) { setCreatedId(saved.id); await reload(); throw error }
          }
          await openCreated(saved.id)
        })
      }}>
        <label>프로젝트명 (필수)<input ref={nameInput} name="name" required pattern=".*\S.*" title="공백 외의 내용을 입력해 주세요." /></label>
        <label>소개 (선택)<textarea name="description" placeholder="어떤 프로젝트인가요?" /></label>
        <DateRangeFields required />
        <BannerPicker choice={cover} onSelect={file => setCover(file ?? undefined)} disabled={action.pending} />
        {action.error && <p className="status-feedback is-error" role="alert">{action.error}</p>}
        <div className="actions form-footer"><button className="primary" disabled={action.pending}>{action.pending ? '만드는 중' : '만들기'}</button></div>
      </form>}
    </FormPanel> : projects.length ? <>
      <div className="team-directory-tools">
        <SearchField inputRef={searchInput} label="프로젝트 검색" placeholder="프로젝트명 또는 소개로 찾기" value={query} onChange={changeQuery} />
        <label className="team-sort">정렬
          <select value={sort} onChange={event => { setSort(event.target.value as typeof sort); setLimit(10) }}>
            <option value="recommended">추천순 (고정·최근 방문 먼저)</option>
            <option value="deadline">마감 빠른 순</option>
            <option value="name">이름순</option>
          </select></label>
      </div>
      <p className="muted" role="status">{query.trim() ? `검색 결과 ${matches.length}개` : `프로젝트 ${matches.length}개`}</p>
      {matches.length ? <ProjectRows projects={matches} limit={limit} onOpen={onOpen} reload={reload} /> : <div className="project-empty">
        <p role="status">검색 결과가 없어요.</p>
        <button type="button" onClick={() => { changeQuery(''); searchInput.current?.focus() }}>검색 초기화</button>
      </div>}
      {matches.length > 10 && <More shown={limit} total={matches.length} label="프로젝트" nextId={matches[limit] && 'project-link-' + matches[limit].id} onMore={() => setLimit(count => count + 10)} />}
    </> : <Empty action={<a href="#projects/new">새 프로젝트 만들기</a>}>참여 중인 프로젝트가 없어요. 프로젝트를 만들고 팀원을 초대해 보세요. 초대받았다면 초대 메일의 링크를 열어 주세요.</Empty>}
  </div>
}
