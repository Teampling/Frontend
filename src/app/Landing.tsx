import { useState } from 'react'
import type { Project } from '../data'
import { Heading } from '../shared/ui/Content'
import '../coordination/coordination.css'
import '../projects/project-files.css'
import { CheckProgress } from '../submission/CheckProgress'
import { shiftDay } from '../shared/dates'
import { Avatar } from '../shared/ui/Avatar'
import { searchMatches } from '../shared/ui/ListControls'
import { formatKoreanDate } from '../tasks/taskDates'
import { sortTasks } from '../tasks/taskList'
import { checked, exampleProject, members, total, uploads } from './landingExample'
import { LandingTasks } from './LandingTasks'
import { ExampleChecklist, FeatureChecks, FeatureRequests, FeatureTasks } from './LandingFeatures'

const tabs = ['할 일', '달력', '자료', '완료 점검'] as const
type Tab = typeof tabs[number]

function Files() {
  const [query, setQuery] = useState('')
  const posters = uploads.filter(file => searchMatches(query, file.name, '전시 포스터 디자인'))
  const photos = searchMatches(query, '전시 사진.zip', '전시 사진 선정')
  function posterRow(file: typeof uploads[number]) {
    return <div className="resource-file">
      <strong>{file.name}</strong>
      <div className="resource-file-labels"><span>{file.order}</span><span>{file.review}</span></div>
    </div>
  }
  return <section className="project-files preview-materials">
    <Heading title="할 일에 첨부된 자료" />
    <div className="project-file-filters">
      <label>검색<input type="search" placeholder="파일명 또는 할 일 제목" value={query} onChange={e => setQuery(e.target.value)} /></label>
    </div>
    {!!posters.length && <article>
      <h3>전시 포스터 디자인</h3>
      {posterRow(posters[0])}
      {posters.length > 1 && <div className="project-file-more">
        <h4>같은 할 일의 다른 파일</h4>
        {posterRow(posters[1])}
      </div>}
    </article>}
    {photos && <article>
      <h3>전시 사진 선정</h3>
      <div className="resource-file"><strong>전시 사진.zip</strong>
        <div className="resource-file-labels"><span>승인됨</span><span data-pin="ready">완료할 파일</span></div>
      </div>
    </article>}
    {!posters.length && !photos && <p role="status">검색 결과가 없어요.</p>}
  </section>
}

function Checks({ project }: { project: Project }) {
  return <section className="submission-page">
    <h2>완료 점검</h2>
    <section className="submission-overview" aria-label="완료 요약">
      <p className="submission-conclusion">확인할 항목이 {total - checked}개 남았어요.</p>
      <CheckProgress passed={checked} total={total} />
      <dl className="submission-summary">
        <div><dt>완료 마감</dt><dd>{formatKoreanDate(shiftDay(project.due, -1))} 18:00</dd></div>
        <div><dt>완료 담당자</dt><dd>김다은 · 예비 정윤서</dd></div>
        <div><dt>진행 상태</dt><dd>{checked}/{total} 확인 완료 · <span className="submission-needs">확인 필요</span></dd></div>
        <div><dt>수동 완료 기록</dt><dd>아직 없음</dd></div>
      </dl>
      <ExampleChecklist />
    </section>
  </section>
}

export function Landing({ onSignup }: { onSignup: (source: 'landing-hero-actions' | 'landing-closing') => void }) {
  const [tab, setTab] = useState<Tab>('할 일')
  const [project] = useState(exampleProject)
  const [entries] = useState(() => sortTasks(project.tasks.map(task => ({ project, task }))))
  function scrollToPreview() {
    const target = document.getElementById('landing-preview')
    if (!target) return
    target.querySelector<HTMLButtonElement>('.project-links [aria-pressed=true]')?.focus({ preventScroll: true })
    const reduceMotion = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches
    window.scrollTo({ top: target.getBoundingClientRect().top + window.scrollY - 20, behavior: reduceMotion ? 'auto' : 'smooth' })
  }
  return <main className="landing-main">
    <div className="landing-intro">
      <h1 id="landing-title">누가 뭘 맡았는지,<span>더 묻지 않아도 되도록.</span></h1>
      <div className="landing-pitch">
        <p>복잡한 설정 없이 팀을 열고 첫 할 일을 올려 보세요. 아래에서 바로 체험할 수 있어요.</p>
        <div className="landing-hero-actions">
          <button type="button" className="landing-cta is-primary" onClick={() => onSignup('landing-hero-actions')}>지금 시작하기</button>
          <button type="button" className="landing-cta is-secondary" onClick={scrollToPreview}>예시 둘러보기</button>
        </div>
      </div>
    </div>
    <section id="landing-preview" className="landing-workspace" aria-label="프로젝트 미리보기">
      <header className="studio-cover">
        <div className="cover-title"><p>프로젝트 미리보기 · 예시 데이터</p><h2>{project.name}</h2></div>
        <div className="cover-info">
          <span className="cover-members" aria-label="팀원 4명">{members.map(m => <Avatar key={m.id} name={m.username} />)}</span>
          <span>프로젝트 종료 {formatKoreanDate(project.due)}</span>
        </div>
      </header>
      <nav className="project-links" aria-label="프로젝트 메뉴">
        {tabs.map(label => <button key={label} type="button" aria-pressed={tab === label} onClick={() => setTab(label)}>{label}</button>)}
      </nav>
      <div className="project-space">
        {tab === '자료' ? <Files /> : tab === '완료 점검' ? <Checks project={project} /> : <LandingTasks key={tab} calendar={tab === '달력'} entries={entries} />}
      </div>
    </section>
    <div className="landing-features">
      <section className="feature-row" aria-labelledby="feature-tasks-title">
        <div className="feature-copy">
          <h2 id="feature-tasks-title"><span className="feature-num">01</span> · 할 일과 마감일</h2>
          <p className="feature-lead">오늘 마감인 일, 단톡방 뒤지지 않아도 바로 보입니다.</p>
          <p className="feature-body">목록과 달력에서 담당자와 남은 마감을 확인하고, 검토가 필요한 일은 보드의 '검토 대기'에 따로 모아 둡니다.</p>
        </div>
        <div className="feature-visual"><FeatureTasks entries={entries} /></div>
      </section>
      <section className="feature-row is-reversed" aria-labelledby="feature-requests-title">
        <div className="feature-copy">
          <h2 id="feature-requests-title"><span className="feature-num">02</span> · 팀원 요청과 첨부 자료</h2>
          <p className="feature-lead">잠깐 봐달라는 요청과 넘겨줄 일을 섞지 않습니다.</p>
          <p className="feature-body">도움이 필요하면 '도움 요청', 담당자를 바꿀 땐 '담당 변경 요청'으로 나눕니다. 첨부 파일도 업로드 버전과 검토 상태가 남아 최종본을 헷갈리지 않습니다.</p>
        </div>
        <div className="feature-visual"><FeatureRequests /></div>
      </section>
      <section className="feature-row" aria-labelledby="feature-checks-title">
        <div className="feature-copy">
          <h2 id="feature-checks-title"><span className="feature-num">03</span> · 마감 전 완료 점검</h2>
          <p className="feature-lead">파일만 올라왔다고 끝난 게 아니니까.</p>
          <p className="feature-body">팀장이 정한 완료 조건에 맞춰 빠진 파일과 남은 승인을 한눈에 체크합니다. 조건을 모두 채우면 담당자가 최종 완료를 기록합니다.</p>
        </div>
        <div className="feature-visual"><FeatureChecks /></div>
      </section>
    </div>
    <section className="landing-closing" aria-labelledby="landing-closing-title">
      <h2 id="landing-closing-title">지금 팀 공간을 만들고, 첫 할 일을 올려 보세요.</h2>
      <button type="button" className="landing-cta is-primary" onClick={() => onSignup('landing-closing')}>회원가입하고 시작하기</button>
    </section>
  </main>
}
