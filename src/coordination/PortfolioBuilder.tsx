import { useLayoutEffect, useRef, useState } from 'react'
import type { ReactNode } from 'react'
import { createPortal } from 'react-dom'
import { registerPortfolioNavigationGuard } from '../app/useHashRoute'
import type { Offline, Person, Request, Work } from './api'
import { portfolioText } from './evidence'
import type { Evidence } from './evidence'
import { padCount } from './caseStudy'
import type { Tone } from './caseStudy'
import { buildPortfolioModel } from './portfolioDocument'
import type { CardOverride, PortfolioDraft } from './portfolioDocument'
import { InlineBlock, InlineText } from './InlineEdit'

type Props = {
  projectName: string; projectRole?: string; description?: string; period?: string
  projectId?: string; memberId?: string; people?: Person[]; works?: Work[]; requests?: Request[]
  allEvidence?: Evidence[]; allOffline?: Offline[]
  chosen: Evidence[]; saving: boolean
  remove: (id: string) => void; clear: () => void; children: ReactNode
}

function usePortfolioGuard(dirty: boolean) {
  useLayoutEffect(() => {
    if (!dirty) return
    const release = registerPortfolioNavigationGuard()
    function unload(event: BeforeUnloadEvent) {
      event.preventDefault()
      event.returnValue = true
    }
    window.addEventListener('beforeunload', unload)
    return () => {
      window.removeEventListener('beforeunload', unload)
      release()
    }
  }, [dirty])
}

function StatusBadge({ tone, children }: { tone: Tone; children: ReactNode }) {
  return <span className={`pf-badge pf-badge-${tone}`}>{children}</span>
}

export function PortfolioBuilder({
  projectName, projectRole, description, period, projectId, memberId,
  people = [], works = [], requests = [], allEvidence = [], allOffline = [],
  chosen, remove, clear, saving, children,
}: Props) {
  const preview = useRef<HTMLElement>(null)
  const [context, setContext] = useState('')
  const [dates, setDates] = useState('')
  const [author, setAuthor] = useState('')
  const [role, setRole] = useState('')
  const [draft, setDraft] = useState<PortfolioDraft>()
  const [titleOverride, setTitleOverride] = useState<string>()
  const [cards, setCards] = useState<Record<string, CardOverride>>({})
  const [exporting, setExporting] = useState(false)
  // A changed selection (including a new offline version) must not publish the old story.
  const source = JSON.stringify(chosen)
  const changed = Boolean(draft && draft.source !== source)
  function edit(field: 'action' | 'result', value: string) {
    // Once edited against another set of records, the draft needs explicit approval even after switching back.
    setDraft({ ...draft, source: changed ? null : source, [field]: value })
  }
  function updateCard(id: string, field: 'title' | 'summary', value: string) {
    setCards(previous => ({ ...previous, [id]: { ...previous[id], [field]: value } }))
  }
  const intro = portfolioText(description || '')
  const model = buildPortfolioModel({
    projectName, projectRole, description, period, projectId, memberId,
    people, works, requests, allEvidence, allOffline, chosen,
  }, { context, dates, author, role, draft, titleOverride, cards })
  const titleDirty = titleOverride !== undefined && model.title !== (portfolioText(projectName) || '프로젝트')
  const cardDirty = Object.keys(cards).some(id => chosen.some(row => row.id === id))
  usePortfolioGuard(Boolean(context || dates || author || role || draft || titleDirty || cardDirty))

  async function downloadWord() {
    if (!chosen.length || exporting) return
    setExporting(true)
    try {
      const module = await import('./portfolioDocx')
      await module.savePortfolioDocx(model)
    } finally {
      setExporting(false)
    }
  }

  // Only the masked document is shared by the preview, the print portal and the Word export.
  function documentBody(print: boolean) {
    if (!chosen.length) return <p className="pf-placeholder">내보낼 기록을 선택하면 여기에 초안이 표시돼요.</p>
    const editable = !print
    const authorName = model.authorName
    const metrics = model.metrics
    const titleRaw = titleOverride ?? model.title
    const actionRaw = draft?.action ?? model.suggestion
    const resultRaw = draft?.result ?? ''
    const correctionNote = (note: { who: string; status: string; quote: string }) =>
      <div className="pf-review">
        <div className="pf-rv-head"><span className="pf-rv-who">{note.who}</span><span className="pf-rv-status">{note.status}</span></div>
        <p className="pf-rv-quote">“{note.quote}”</p>
      </div>

    return <div className="portfolio-sheet pf-sheet">
      {/* ---------------- PAGE 1 — 개요 · 기여 지표 · Case Study ---------------- */}
      <section className="pf-page" aria-label="1쪽 개요와 기여 지표">
        <div className="pf-topline">
          <div className="pf-brand"><span className="pf-mark" aria-hidden="true">T</span><span>Teampling</span><span className="pf-bsep" aria-hidden="true"></span><span className="pf-brand-sub">Verified Portfolio</span></div>
          <div className="pf-topmeta">CASE STUDY · {model.issued} 발급</div>
        </div>

        <header className="pf-hero">
          <div className="pf-eyebrow">{model.eyebrow}</div>
          <InlineText editable={editable} name="title" label="프로젝트 제목" as="h1" value={model.title}
            raw={titleRaw} onChange={setTitleOverride} maxLength={120} editPlaceholder="프로젝트 제목">
            {model.title}{model.periodText && <><span className="pf-h1-dash">—</span><span className="pf-h1-sub">{model.periodText}</span></>}
          </InlineText>
          {(model.background.length > 0 || editable) && <InlineText editable={editable} name="lead" label="프로젝트 소개"
            as="p" className="pf-lead" value={model.lead.join(' ')} raw={context} onChange={setContext}
            multiline maxLength={2000} placeholder="프로젝트 소개를 입력하려면 눌러 주세요."
            editPlaceholder="누구를 위해 어떤 문제를 해결하는 프로젝트인가요?">
            {model.lead.join(' ')}
          </InlineText>}
        </header>

        {model.hasMeta && <div className="pf-meta-card">
          {model.periodText && <div className="pf-meta-item">
            <div className="pf-meta-label">프로젝트 기간</div>
            <div className="pf-meta-val">{model.periodText}</div>
          </div>}
          {!!model.people.length && <div className="pf-meta-item">
            <div className="pf-meta-label">팀 구성 · {model.people.length}인</div>
            <div className="pf-meta-val">{model.people.map(person => <span className="pf-meta-line" key={person.id}>
              <b>{person.name}</b>{person.me ? ' · 나' : ''}
            </span>)}</div>
          </div>}
          {(authorName || model.roleTokens.length > 0) && <div className="pf-meta-item">
            <div className="pf-meta-label">내 역할</div>
            <div className="pf-pills">
              {authorName && <span className="pf-pill pf-pill-solid">{authorName}</span>}
              {model.roleTokens.map((token, index) => <span className="pf-pill" key={`${token}:${index}`}>{token}</span>)}
            </div>
          </div>}
        </div>}

        <div className="pf-sec-head">
          <div className="pf-sec-title"><span className="pf-sec-no">01</span> 기여 지표</div>
          <div className="pf-sec-note">팀플링에 기록된 활동 데이터 기준 · {model.issued}</div>
        </div>
        <div className="pf-metrics">
          <div className="pf-metric">
            <div className="pf-m-label">담당 할 일</div>
            <div className="pf-m-num">{padCount(metrics.assigned)}<small>건</small></div>
            <div className="pf-m-sub">{metrics.worksTotal
              ? <>전체 {metrics.worksTotal}건 중 완료 {metrics.done}<br />진행 중 {metrics.doing} · 시작 전 {metrics.planned}</>
              : '담당한 할 일이 없습니다.'}</div>
          </div>
          <div className="pf-metric">
            <div className="pf-m-label">제출 산출물</div>
            <div className="pf-m-num">{padCount(metrics.deliverableWorks)}<small>건</small></div>
            <div className="pf-m-sub">{metrics.deliverables || metrics.files
              ? <>결과물 등록 {metrics.deliverables}건 · 파일 첨부 {metrics.files}건{metrics.maxOfflineVersion > 1 && <><br />버전 누적 v1→v{metrics.maxOfflineVersion}</>}</>
              : '아직 등록된 산출물이 없습니다.'}</div>
          </div>
          <div className="pf-metric">
            <div className="pf-m-label">동료 검토 이력</div>
            <div className="pf-m-num">{padCount(metrics.reviews)}<small>건</small></div>
            <div className="pf-m-sub">{metrics.reviews
              ? <>검토 요청 {metrics.reviewRequests} · 승인 {metrics.reviewApprovals}{metrics.reviewChanges > 0 && <><br />수정 요청 {metrics.reviewChanges}건</>}</>
              : '아직 동료 검토 기록이 없습니다.'}</div>
          </div>
          <div className="pf-metric pf-metric-accent">
            <div className="pf-m-label">오프라인 기여</div>
            <div className="pf-m-num">{padCount(metrics.offlineOwned)}<small>건</small></div>
            <div className="pf-m-sub">{(() => {
              if (!metrics.offlineOwned) return '직접 기록한 오프라인 기여가 없습니다.'
              const parts: ReactNode[] = []
              if (metrics.offlineConfirmed > 0) parts.push(<span key="confirmed"><span className="pf-okbadge">{(metrics.confirmedNames.join('·') || '팀원')} 확인 완료</span>{metrics.offlineOwned > metrics.offlineConfirmed ? ' · ' : ''}</span>)
              if (metrics.offlinePending > 0) parts.push(<span key="pending">확인 대기 {metrics.offlinePending}건{metrics.offlineCorrection > 0 ? ' · ' : ''}</span>)
              if (metrics.offlineCorrection > 0) parts.push(<span key="correction">수정 요청 {metrics.offlineCorrection}건</span>)
              return parts
            })()}</div>
          </div>
        </div>

        <div className="pf-sec-head">
          <div className="pf-sec-title"><span className="pf-sec-no">02</span> Case Study</div>
          <div className="pf-sec-note">프로젝트 배경 → 내가 맡은 핵심 문제 → 성과 요약</div>
        </div>
        <div className="pf-cs-grid">
          <div className="pf-cs-card pf-card">
            <div className="pf-cs-head"><span className="pf-cs-no">01</span><h3>프로젝트 배경</h3></div>
            <InlineBlock editable={editable} name="background" label="프로젝트 배경" raw={context} onChange={setContext}
              maxLength={2000} editPlaceholder="누구를 위해 어떤 문제를 해결하는 프로젝트인가요?">
              {model.background.length > 0
                ? model.background.map((paragraph, index) => <p key={index}>{paragraph}</p>)
                : <p className="pf-empty">프로젝트 배경이 아직 입력되지 않았습니다.</p>}
            </InlineBlock>
          </div>
          <div className="pf-cs-card pf-card">
            <div className="pf-cs-head"><span className="pf-cs-no">02</span><h3>내가 맡은 핵심 문제</h3></div>
            <InlineText editable={editable} name="action" label="내가 맡은 핵심 문제" as="p" value={model.actionText}
              raw={actionRaw} onChange={next => edit('action', next)} multiline maxLength={2000}
              placeholder="핵심 문제와 진행 내용이 아직 입력되지 않았습니다." editPlaceholder="무엇을 어떻게 진행했나요?" />
          </div>
          <div className="pf-cs-card pf-card">
            <div className="pf-cs-head"><span className="pf-cs-no">03</span><h3>성과 요약</h3></div>
            <InlineBlock editable={editable} name="result" label="성과 요약" raw={resultRaw}
              onChange={next => edit('result', next)} maxLength={2000}
              editPlaceholder="실제로 만든 결과물이나 확인할 수 있는 변화를 한 줄씩 적어 주세요.">
              {model.resultItems.length > 0
                ? <ul className="pf-chk">{model.resultItems.map((item, index) => <li key={index}><i className="pf-ck" aria-hidden="true"></i><div>{item}</div></li>)}</ul>
                : <p className="pf-empty">성과 요약이 아직 입력되지 않았습니다.</p>}
            </InlineBlock>
          </div>
        </div>

        {model.deliverables.length > 0 && <div className="pf-deliv">
          <div className="pf-deliv-title">대표 산출물<span>{model.deliverableWorks} WORKS{model.fileCount > 0 ? ` · ${model.fileCount} FILES` : ''}</span></div>
          <div className="pf-deliv-list">
            {model.deliverables.map(row => <span className="pf-fchip" key={row.id}><span className={`pf-ftype${row.file ? ' pf-ftype-file' : ''}`}>{row.kindLabel}</span>{row.title}</span>)}
          </div>
        </div>}

        <div className="pf-footer">
          <span>{model.title}</span>
          <span>Teampling Verified Portfolio · Case Study</span>
          <span className="pf-fno">01 <i>/ 03</i></span>
        </div>
      </section>

      {/* ---------------- PAGE 2 — 핵심 기여 상세 ---------------- */}
      <section className="pf-page" aria-label="2쪽 핵심 기여 상세">
        <div className="pf-topline">
          <div className="pf-runhead"><span className="pf-run-no">02</span>핵심 기여 상세</div>
          <div className="pf-topmeta">{model.title}</div>
        </div>
        <div className="pf-p-intro">
          <div>
            <div className="pf-eyebrow">SELECTED CONTRIBUTIONS · 01 — {padCount(model.chosenCount)}</div>
            <h2>핵심 기여 상세</h2>
          </div>
          <p className="pf-p-intro-note">단순한 제목 나열이 아니라<br />문제 → 해결 → 실제 산출물 → 동료 리뷰의<br />기록을 한 카드에 연결했습니다.</p>
        </div>
        <ol className="pf-contrib-list">
          {chosen.map((row, index) => {
            const contrib = model.contributions[index]
            const custom = cards[row.id] ?? {}
            const titleRaw = custom.title ?? contrib.title
            const summaryRaw = custom.summary ?? (contrib.summary || contrib.fallbackSummary)
            const summaryValue = contrib.summary || contrib.fallbackSummary
            return <li className="pf-contrib-item" key={row.id}>
              <article className="pf-contrib pf-card">
                <div className="pf-c-main">
                  <div className="pf-c-head">
                    <span className="pf-c-idx">{contrib.idx}</span>
                    <InlineText editable={editable} name={`card-title:${row.id}`} label="기여 제목" as="h3"
                      value={contrib.title} raw={titleRaw} onChange={next => updateCard(row.id, 'title', next)} maxLength={160}
                      editPlaceholder="기여 제목" />
                    <StatusBadge tone={contrib.tone}>{contrib.badge}</StatusBadge>
                    {!print && <button type="button" className="pf-remove" aria-label={`${row.title} 빼기`} onClick={() => remove(row.id)}>빼기</button>}
                  </div>
                  <div className="pf-c-meta">
                    <span>담당 <b>{contrib.owner}</b></span>
                    <span className="pf-sep">·</span>
                    <span>구분 <b>{contrib.kindLabel}</b></span>
                    {contrib.isOffline && <><span className="pf-sep">·</span><span>확인자 <b>{contrib.reviewer}</b></span><span className="pf-sep">·</span><span className="pf-mono">v{contrib.version}</span></>}
                    {contrib.stateText && !contrib.isOffline && <><span className="pf-sep">·</span><span>작업 상태 <b>{contrib.stateText}</b></span></>}
                  </div>
                  <div className="pf-ps">
                    <span className="pf-tag pf-tag-q">{contrib.tag}</span>
                    <InlineText editable={editable} name={`card-summary:${row.id}`} label="기여 요약" as="p"
                      value={summaryValue} raw={summaryRaw} onChange={next => updateCard(row.id, 'summary', next)}
                      multiline maxLength={2000} editPlaceholder="이 기여의 내용을 적어 주세요." />
                    <span className="pf-tag pf-tag-a">{contrib.answerTag}</span>
                    <p>{contrib.answerText}</p>
                  </div>
                  <div className="pf-c-bottom">
                    <div className="pf-files">
                      <span className="pf-fchip"><span className={`pf-ftype${contrib.kind === 'file' ? ' pf-ftype-file' : ''}`}>{contrib.kindLabel}</span>{contrib.title}</span>
                      {contrib.isOffline && <span className="pf-fchip"><span className="pf-ftype pf-ftype-version">v{contrib.version}</span>기록 버전</span>}
                    </div>
                    {contrib.isOffline && contrib.confirmed && <div className="pf-linkline"><span className="pf-arrow">→</span><b>{contrib.reviewer}</b> 확인 완료 · 팀원 확인 기록으로 인증됨</div>}
                    {contrib.correction && correctionNote(contrib.correction)}
                  </div>
                </div>
                <aside className="pf-c-visual">
                  <div className="pf-vstats">
                    {contrib.stats.map((stat, statIndex) => <div className="pf-vstat" key={statIndex}>
                      <b>{stat.value}</b><span>{stat.label}{stat.caption && <em>{stat.caption}</em>}</span>
                    </div>)}
                  </div>
                </aside>
              </article>
            </li>
          })}
        </ol>
        <div className="pf-footer">
          <span>{model.title}</span>
          <span>Teampling Verified Portfolio · Selected Contributions</span>
          <span className="pf-fno">02 <i>/ 03</i></span>
        </div>
      </section>

      {/* ---------------- PAGE 3 — 협업 이력 & 검증 배너 ---------------- */}
      <section className="pf-page" aria-label="3쪽 협업 이력과 검증">
        <div className="pf-topline">
          <div className="pf-runhead"><span className="pf-run-no">03</span>협업 이력 &amp; 검증 기록</div>
          <div className="pf-topmeta">{model.title}</div>
        </div>
        <div className="pf-p3-intro">
          <div className="pf-eyebrow">COLLABORATION HISTORY · VERIFIED RECORDS</div>
          <h2>협업 이력 &amp; 검증</h2>
          <p>선택한 기여 기록의 오프라인 확인과 동료 검토 · 승인 상태를 시간 순서로 정리했습니다.</p>
        </div>

        <div className="pf-p3-mid">
          <div className="pf-offline-block">
            <div className="pf-block-title">오프라인·회의 기여 <span className="pf-count">{model.offlineCountText}</span></div>
            {model.offline.length > 0 ? model.offline.map(item => {
              return <div className="pf-off-card pf-card" key={item.id}>
                <div className="pf-off-top">
                  {item.confirmed
                    ? <span className="pf-vbadge"><i className="pf-vck" aria-hidden="true"></i>{item.reviewer} 확인 완료</span>
                    : <StatusBadge tone={item.tone}>{item.badge}</StatusBadge>}
                  <span className="pf-off-date">{item.topText}</span>
                </div>
                <h4>{item.title}</h4>
                <p>{item.summary}</p>
                {item.correction && correctionNote(item.correction)}
                <div className="pf-off-meta"><span>확인자 <b>{item.reviewer}</b></span><span>·</span><span>버전 <b>v{item.version}</b></span></div>
              </div>
            }) : <p className="pf-empty pf-offline-empty">{model.offlineEmptyText}</p>}
          </div>
          <div className="pf-approvals">
            <div className="pf-block-title">동료 검토·승인 이력 <span className="pf-count">{model.reviewCountText}</span></div>
            <table className="pf-appr">
              <thead>
                <tr><th>할 일·산출물</th><th>관계</th><th>승인·검토 결과</th></tr>
              </thead>
              <tbody>
                {model.reviews.map(row => <tr key={row.key}>
                  <td className="pf-t-work">{row.title}<span>{row.sub}</span></td>
                  <td className="pf-t-who">{row.relation}</td>
                  <td className="pf-t-res"><StatusBadge tone={row.tone}>{row.status}</StatusBadge><span className="pf-t-sub">{row.detail}</span></td>
                </tr>)}
              </tbody>
            </table>
          </div>
        </div>

        <div className="pf-verified">
          <div className="pf-vb-seal"><b>T</b><span>VERIFIED</span></div>
          <div className="pf-vb-main">
            <h3>Teampling Verified Portfolio <span>팀플링 검증 포트폴리오</span></h3>
            <p>{model.verification.paragraph}</p>
            <div className="pf-vb-meta">
              <span>PROJECT ID <b>{model.verification.projectId}</b></span>
              <span>발급일 <b>{model.verification.issued}</b></span>
              <span><b>teampling.kro.kr</b></span>
            </div>
          </div>
          <div className="pf-vb-steps">
            {model.verification.steps.map(step => <div className="pf-vstep" key={step.no}>
              <b>{step.no}</b><span>{step.label}<em>{step.detail}</em></span>
            </div>)}
          </div>
        </div>

        <div className="pf-footer">
          <span>{model.title}</span>
          <span>Teampling Verified Portfolio · Timeline &amp; Records</span>
          <span className="pf-fno">03 <i>/ 03</i></span>
        </div>
      </section>
    </div>
  }

  return <div className="portfolio-builder">
    <div className="portfolio-editor">
      {children}
      {!!chosen.length && <button type="button" className="portfolio-jump" onClick={() => {
        preview.current?.focus({ preventScroll: true })
        preview.current?.scrollIntoView({ block: 'start' })
      }}>PDF 미리보기로 이동</button>}
      <section className="portfolio-story" aria-label="포트폴리오 편집">
        <h3>기여 내용 다듬기</h3>
        <p>입력한 내용은 PDF와 Word 파일에 반영돼요. 이 화면을 나가면 초안은 사라져요.</p>
        {period && <label className="portfolio-period"><input name="portfolioPeriod" type="checkbox" checked={dates === period}
          onChange={event => setDates(event.target.checked ? period : '')} />프로젝트 기간 표시 · {period}</label>}
        <div className="portfolio-context">
          <label htmlFor="portfolio-context">프로젝트 소개</label>
          {intro && !context && <button type="button" onClick={() => setContext(intro)}>프로젝트 소개 불러오기</button>}
        </div>
        <textarea id="portfolio-context" name="portfolioContext" rows={2} value={context} onChange={event => setContext(event.target.value)}
          placeholder="누구를 위해 어떤 문제를 해결하는 프로젝트인가요?" />
        <label>작성자 이름 (선택)<input name="portfolioAuthor" value={author} autoComplete="off" maxLength={60}
          onChange={event => setAuthor(event.target.value)} placeholder="PDF에 표시할 이름" /></label>
        <div className="portfolio-context">
          <label htmlFor="portfolio-role">맡은 역할</label>
          {projectRole && !role && <button type="button" onClick={() => setRole(projectRole)}>{projectRole}으로 입력</button>}
        </div>
        <input id="portfolio-role" name="portfolioRole" value={role} maxLength={120} onChange={event => setRole(event.target.value)}
          placeholder="어떤 부분을 책임졌나요?" />
        <label>주요 기여<textarea name="portfolioAction" rows={4} value={draft?.action ?? model.suggestion}
          onChange={event => edit('action', event.target.value)} placeholder="무엇을 어떻게 진행했나요?" /></label>
        <label>결과와 변화<textarea name="portfolioResult" rows={3} value={draft?.result ?? ''}
          onChange={event => edit('result', event.target.value)}
          placeholder="실제로 만든 결과물이나 확인할 수 있는 변화를 한 줄씩 적어 주세요." /></label>
        {changed && !!chosen.length && <div role="status">
          <p>선택한 기록이 바뀌어 이전에 쓴 기여와 결과는 PDF에서 뺐어요. 내용을 확인한 뒤 다시 반영해 주세요.</p>
          <button type="button" onClick={() => setDraft({ ...draft, source })}>수정한 글 반영</button>
        </div>}
      </section>
    </div>
    <section ref={preview} tabIndex={-1} className="portfolio-preview" aria-label="포트폴리오 미리보기">
      <h3>미리보기 <span role="status">{chosen.length}개 선택</span></h3>
      <div className="tp-coord-actions">
        <button type="button" disabled={!chosen.length || saving} onClick={() => window.print()}>
          선택한 {chosen.length}개 인쇄 / PDF 저장
        </button>
        <button type="button" disabled={!chosen.length || saving || exporting} onClick={() => void downloadWord()}>
          Word(.docx) 다운로드
        </button>
        {!!chosen.length && <button type="button" onClick={clear}>선택 해제</button>}
      </div>
      <small>공유 전에 개인정보를 확인해 주세요. 페이지 주소를 숨기려면 인쇄 설정에서 머리글과 바닥글을 꺼 주세요.</small>
      <small className="pf-inline-hint">문서의 제목·배경·핵심 문제·성과·기여 카드를 누르면 그 자리에서 고칠 수 있어요. 고친 내용은 PDF와 Word 파일에 함께 담겨요.</small>
      {documentBody(false)}
      {typeof document !== 'undefined' && createPortal(<article className="tp-coord-print">{documentBody(true)}</article>, document.body)}
    </section>
  </div>
}
