import { useLayoutEffect, useRef, useState } from 'react'
import type { ReactNode } from 'react'
import { createPortal } from 'react-dom'
import { registerPortfolioNavigationGuard } from '../app/useHashRoute'
import type { Offline, Person, Request, Work } from './api'
import { contributionStory, portfolioText } from './evidence'
import type { Evidence } from './evidence'
import {
  caseStudyMetrics, formatIssueDate, KIND_LABEL, offlineFromRow, padCount, peerReviewRows,
  portfolioChecklist, portfolioParagraphs, recordKind, recordStatus, workStateLabel,
} from './caseStudy'
import type { Tone } from './caseStudy'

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
  const [draft, setDraft] = useState<{ source: string | null; action?: string; result?: string }>()
  // A changed selection (including a new offline version) must not publish the old story.
  const source = JSON.stringify(chosen)
  const changed = draft && draft.source !== source
  function edit(field: 'action' | 'result', value: string) {
    // Once edited against another set of records, the draft needs explicit approval even after switching back.
    setDraft({ ...draft, source: changed ? null : source, [field]: value })
  }
  const suggestion = contributionStory(chosen)
  const intro = portfolioText(description || '')
  usePortfolioGuard(Boolean(context || dates || author || role || draft))

  const issued = formatIssueDate()
  const title = portfolioText(projectName) || '프로젝트'
  const periodText = dates === period && period ? period : ''
  const maskedName = (id: string) => {
    if (!id) return ''
    return portfolioText(people.find(person => person.id === id)?.name ?? '') || '팀원'
  }
  const metrics = caseStudyMetrics({ works, evidence: allEvidence, offline: allOffline, people, memberId, chosen })
  const reviews = peerReviewRows({ chosen, allOffline, works, requests, people, memberId })

  // Only the masked document is shared by the preview and the browser's print shortcut.
  function documentBody(print: boolean) {
    if (!chosen.length) return <p className="pf-placeholder">내보낼 기록을 선택하면 여기에 초안이 표시돼요.</p>
    const authorName = portfolioText(author)
    const ownerLabel = authorName || (memberId ? maskedName(memberId) : '') || '나'
    const roleTokens = role.split(/[\n,·/|]+/).map(token => portfolioText(token)).filter(Boolean)
    const hasMeta = Boolean(periodText || people.length || authorName || roleTokens.length)
    const background = portfolioParagraphs(context)
    const actionText = changed ? suggestion : portfolioText(draft?.action ?? suggestion)
    const resultItems = changed ? [] : portfolioChecklist(draft?.result ?? '')
    const deliverables = chosen.filter(row => ['result', 'file'].includes(recordKind(row)))
    const deliverableWorks = new Set(deliverables.map(row => portfolioText(row.title) || '기여 기록')).size
    const fileCount = deliverables.filter(row => recordKind(row) === 'file').length
    const offlineCards = chosen.flatMap(row => {
      const item = offlineFromRow(row, allOffline)
      return item && (!memberId || item.owner_id === memberId) ? [{ row, item }] : []
    })
    const offlineSub = (() => {
      if (!metrics.offlineOwned) return '직접 기록한 오프라인 기여가 없습니다.'
      const parts: ReactNode[] = []
      if (metrics.offlineConfirmed > 0) parts.push(<span key="confirmed"><span className="pf-okbadge">{(metrics.confirmedNames.join('·') || '팀원')} 확인 완료</span>{metrics.offlineOwned > metrics.offlineConfirmed ? ' · ' : ''}</span>)
      if (metrics.offlinePending > 0) parts.push(<span key="pending">확인 대기 {metrics.offlinePending}건{metrics.offlineCorrection > 0 ? ' · ' : ''}</span>)
      if (metrics.offlineCorrection > 0) parts.push(<span key="correction">수정 요청 {metrics.offlineCorrection}건</span>)
      return parts
    })()
    const correctionNote = (item: Offline) => {
      const text = portfolioText(item.correction || '')
      if (item.status !== 'correction' || !text) return null
      return <div className="pf-review">
        <div className="pf-rv-head"><span className="pf-rv-who">{maskedName(item.reviewer_id)} · 수정 요청</span><span className="pf-rv-status">반영 후 재확인 요청</span></div>
        <p className="pf-rv-quote">“{text}”</p>
      </div>
    }

    return <div className="portfolio-sheet pf-sheet">
      {/* ---------------- PAGE 1 — 개요 · 기여 지표 · Case Study ---------------- */}
      <section className="pf-page" aria-label="1쪽 개요와 기여 지표">
        <div className="pf-topline">
          <div className="pf-brand"><span className="pf-mark" aria-hidden="true">T</span><span>Teampling</span><span className="pf-bsep" aria-hidden="true"></span><span className="pf-brand-sub">Verified Portfolio</span></div>
          <div className="pf-topmeta">CASE STUDY · {issued} 발급</div>
        </div>

        <header className="pf-hero">
          <div className="pf-eyebrow">{periodText ? `${periodText} 프로젝트` : '팀 프로젝트 포트폴리오'}</div>
          <h1>{title}{periodText && <><span className="pf-h1-dash">—</span><span className="pf-h1-sub">{periodText}</span></>}</h1>
          {background.length > 0 && <p className="pf-lead">{background.join(' ')}</p>}
        </header>

        {hasMeta && <div className="pf-meta-card">
          {periodText && <div className="pf-meta-item">
            <div className="pf-meta-label">프로젝트 기간</div>
            <div className="pf-meta-val">{periodText}</div>
          </div>}
          {!!people.length && <div className="pf-meta-item">
            <div className="pf-meta-label">팀 구성 · {people.length}인</div>
            <div className="pf-meta-val">{people.map(person => <span className="pf-meta-line" key={person.id}>
              <b>{maskedName(person.id)}</b>{person.id === memberId ? ' · 나' : ''}
            </span>)}</div>
          </div>}
          {(authorName || roleTokens.length > 0) && <div className="pf-meta-item">
            <div className="pf-meta-label">내 역할</div>
            <div className="pf-pills">
              {authorName && <span className="pf-pill pf-pill-solid">{authorName}</span>}
              {roleTokens.map((token, index) => <span className="pf-pill" key={`${token}:${index}`}>{token}</span>)}
            </div>
          </div>}
        </div>}

        <div className="pf-sec-head">
          <div className="pf-sec-title"><span className="pf-sec-no">01</span> 기여 지표</div>
          <div className="pf-sec-note">팀플링에 기록된 활동 데이터 기준 · {issued}</div>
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
            <div className="pf-m-sub">{offlineSub}</div>
          </div>
        </div>

        <div className="pf-sec-head">
          <div className="pf-sec-title"><span className="pf-sec-no">02</span> Case Study</div>
          <div className="pf-sec-note">프로젝트 배경 → 내가 맡은 핵심 문제 → 성과 요약</div>
        </div>
        <div className="pf-cs-grid">
          <div className="pf-cs-card pf-card">
            <div className="pf-cs-head"><span className="pf-cs-no">01</span><h3>프로젝트 배경</h3></div>
            {background.length > 0
              ? background.map((paragraph, index) => <p key={index}>{paragraph}</p>)
              : <p className="pf-empty">프로젝트 배경이 아직 입력되지 않았습니다.</p>}
          </div>
          <div className="pf-cs-card pf-card">
            <div className="pf-cs-head"><span className="pf-cs-no">02</span><h3>내가 맡은 핵심 문제</h3></div>
            {actionText
              ? <p>{actionText}</p>
              : <p className="pf-empty">핵심 문제와 진행 내용이 아직 입력되지 않았습니다.</p>}
          </div>
          <div className="pf-cs-card pf-card">
            <div className="pf-cs-head"><span className="pf-cs-no">03</span><h3>성과 요약</h3></div>
            {resultItems.length > 0
              ? <ul className="pf-chk">{resultItems.map((item, index) => <li key={index}><i className="pf-ck" aria-hidden="true"></i><div>{item}</div></li>)}</ul>
              : <p className="pf-empty">성과 요약이 아직 입력되지 않았습니다.</p>}
          </div>
        </div>

        {deliverables.length > 0 && <div className="pf-deliv">
          <div className="pf-deliv-title">대표 산출물<span>{deliverableWorks} WORKS{fileCount > 0 ? ` · ${fileCount} FILES` : ''}</span></div>
          <div className="pf-deliv-list">
            {deliverables.map(row => {
              const kind = recordKind(row)
              return <span className="pf-fchip" key={row.id}><span className={`pf-ftype${kind === 'file' ? ' pf-ftype-file' : ''}`}>{KIND_LABEL[kind]}</span>{portfolioText(row.title) || '기여 기록'}</span>
            })}
          </div>
        </div>}

        <div className="pf-footer">
          <span>{title}</span>
          <span>Teampling Verified Portfolio · Case Study</span>
          <span className="pf-fno">01 <i>/ 03</i></span>
        </div>
      </section>

      {/* ---------------- PAGE 2 — 핵심 기여 상세 ---------------- */}
      <section className="pf-page" aria-label="2쪽 핵심 기여 상세">
        <div className="pf-topline">
          <div className="pf-runhead"><span className="pf-run-no">02</span>핵심 기여 상세</div>
          <div className="pf-topmeta">{title}</div>
        </div>
        <div className="pf-p-intro">
          <div>
            <div className="pf-eyebrow">SELECTED CONTRIBUTIONS · 01 — {padCount(chosen.length)}</div>
            <h2>핵심 기여 상세</h2>
          </div>
          <p className="pf-p-intro-note">단순한 제목 나열이 아니라<br />문제 → 해결 → 실제 산출물 → 동료 리뷰의<br />기록을 한 카드에 연결했습니다.</p>
        </div>
        <ol className="pf-contrib-list">
          {chosen.map((row, index) => {
            const kind = recordKind(row)
            const item = offlineFromRow(row, allOffline)
            const status = recordStatus(row, item)
            const recordTitle = portfolioText(row.title) || '기여 기록'
            const reviewer = item ? maskedName(item.reviewer_id) : ''
            const work = works.find(entry => portfolioText(entry.title) === recordTitle)
            const summaryText = item ? portfolioText(item.summary) : portfolioText(row.summary)
            const stateText = work ? workStateLabel(work.state) : ''
            return <li className="pf-contrib-item" key={row.id}>
              <article className="pf-contrib pf-card">
                <div className="pf-c-main">
                  <div className="pf-c-head">
                    <span className="pf-c-idx">{padCount(index + 1)}</span>
                    <h3>{recordTitle}</h3>
                    <StatusBadge tone={status.tone}>{status.badge}</StatusBadge>
                    {!print && <button type="button" className="pf-remove" aria-label={`${row.title} 빼기`} onClick={() => remove(row.id)}>빼기</button>}
                  </div>
                  <div className="pf-c-meta">
                    <span>담당 <b>{ownerLabel}</b></span>
                    <span className="pf-sep">·</span>
                    <span>구분 <b>{KIND_LABEL[kind]}</b></span>
                    {item && <><span className="pf-sep">·</span><span>확인자 <b>{reviewer}</b></span><span className="pf-sep">·</span><span className="pf-mono">v{item.version}</span></>}
                    {stateText && !item && <><span className="pf-sep">·</span><span>작업 상태 <b>{stateText}</b></span></>}
                  </div>
                  <div className="pf-ps">
                    <span className="pf-tag pf-tag-q">{item ? '활동' : '기록'}</span>
                    <p>{summaryText || status.detail}</p>
                    <span className="pf-tag pf-tag-a">확인</span>
                    <p>{item
                      ? item.status === 'confirmed' ? `${reviewer} 확인 완료 — 앱 밖에서 한 일을 팀원이 확인했습니다.`
                        : item.status === 'correction' ? `${reviewer} 수정 요청 — 아래 수정 내용을 반영한 뒤 다시 확인을 요청할 수 있습니다.`
                          : `${reviewer} 확인 대기 — 팀원이 내용을 확인하면 완료로 표시됩니다.`
                      : status.detail}</p>
                  </div>
                  <div className="pf-c-bottom">
                    <div className="pf-files">
                      <span className="pf-fchip"><span className={`pf-ftype${kind === 'file' ? ' pf-ftype-file' : ''}`}>{KIND_LABEL[kind]}</span>{recordTitle}</span>
                      {item && <span className="pf-fchip"><span className="pf-ftype pf-ftype-version">v{item.version}</span>기록 버전</span>}
                    </div>
                    {item && item.status === 'confirmed' && <div className="pf-linkline"><span className="pf-arrow">→</span><b>{reviewer}</b> 확인 완료 · 팀원 확인 기록으로 인증됨</div>}
                    {item && correctionNote(item)}
                  </div>
                </div>
                <aside className="pf-c-visual">
                  <div className="pf-vstats">
                    <div className="pf-vstat"><b>{KIND_LABEL[kind]}</b><span>기록 구분</span></div>
                    <div className="pf-vstat"><b>{status.badge}</b><span>현재 상태<em>{status.detail}</em></span></div>
                    {item && <div className="pf-vstat"><b>v{item.version}</b><span>기록 버전<em>확인 담당 {reviewer}</em></span></div>}
                    {stateText && !item && <div className="pf-vstat"><b>{stateText}</b><span>작업 상태<em>{recordTitle}</em></span></div>}
                  </div>
                </aside>
              </article>
            </li>
          })}
        </ol>
        <div className="pf-footer">
          <span>{title}</span>
          <span>Teampling Verified Portfolio · Selected Contributions</span>
          <span className="pf-fno">02 <i>/ 03</i></span>
        </div>
      </section>

      {/* ---------------- PAGE 3 — 협업 이력 & 검증 배너 ---------------- */}
      <section className="pf-page" aria-label="3쪽 협업 이력과 검증">
        <div className="pf-topline">
          <div className="pf-runhead"><span className="pf-run-no">03</span>협업 이력 &amp; 검증 기록</div>
          <div className="pf-topmeta">{title}</div>
        </div>
        <div className="pf-p3-intro">
          <div className="pf-eyebrow">COLLABORATION HISTORY · VERIFIED RECORDS</div>
          <h2>협업 이력 &amp; 검증</h2>
          <p>선택한 기여 기록의 오프라인 확인과 동료 검토 · 승인 상태를 시간 순서로 정리했습니다.</p>
        </div>

        <div className="pf-p3-mid">
          <div className="pf-offline-block">
            <div className="pf-block-title">오프라인·회의 기여 <span className="pf-count">{metrics.offlineOwned}건 · 팀원 확인 완료 {metrics.offlineConfirmed}{metrics.offlinePending > 0 ? ` · 확인 대기 ${metrics.offlinePending}` : ''}</span></div>
            {offlineCards.length > 0 ? offlineCards.map(({ row, item }) => {
              const status = recordStatus(row, item)
              const reviewer = maskedName(item.reviewer_id)
              return <div className="pf-off-card pf-card" key={row.id}>
                <div className="pf-off-top">
                  {item.status === 'confirmed'
                    ? <span className="pf-vbadge"><i className="pf-vck" aria-hidden="true"></i>{reviewer} 확인 완료</span>
                    : <StatusBadge tone={status.tone}>{status.badge}</StatusBadge>}
                  <span className="pf-off-date">v{item.version} · 확인 담당 {reviewer}</span>
                </div>
                <h4>{portfolioText(item.title) || '기여 기록'}</h4>
                <p>{portfolioText(item.summary)}</p>
                {correctionNote(item)}
                <div className="pf-off-meta"><span>확인자 <b>{reviewer}</b></span><span>·</span><span>버전 <b>v{item.version}</b></span></div>
              </div>
            }) : <p className="pf-empty pf-offline-empty">선택한 오프라인·회의 기여가 없습니다.{metrics.offlineOwned > 0 ? ` 전체 ${metrics.offlineOwned}건 중 ${metrics.offlineConfirmed}건 팀원 확인 완료.` : ''}</p>}
          </div>
          <div className="pf-approvals">
            <div className="pf-block-title">동료 검토·승인 이력 <span className="pf-count">선택 기록 {chosen.length}건 · 팀플링 원본 대조 가능</span></div>
            <table className="pf-appr">
              <thead>
                <tr><th>할 일·산출물</th><th>관계</th><th>승인·검토 결과</th></tr>
              </thead>
              <tbody>
                {reviews.map(row => <tr key={row.key}>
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
            <p>이 문서는 팀플링 프로젝트 「{title}」에 기록된 할 일 {metrics.worksTotal}건 · 자료 버전 · 동료 검토 · 승인 · 팀원 확인 이력에서 자동 생성되었습니다. 모든 수치와 이력은 프로젝트 화면의 원본 기록과 대조할 수 있습니다.</p>
            <div className="pf-vb-meta">
              <span>PROJECT ID <b>{projectId || '—'}</b></span>
              <span>발급일 <b>{issued}</b></span>
              <span><b>teampling.kro.kr</b></span>
            </div>
          </div>
          <div className="pf-vb-steps">
            <div className="pf-vstep"><b>01</b><span>실제 작업 기록<em>할 일 {metrics.worksTotal}건 · 결과물 {metrics.deliverables}건 · 파일 {metrics.files}건</em></span></div>
            <div className="pf-vstep"><b>02</b><span>동료 검토 · 승인<em>검토 요청 {metrics.reviewRequests}건 · 승인 {metrics.reviewApprovals}건 · 수정 요청 {metrics.reviewChanges}건</em></span></div>
            <div className="pf-vstep"><b>03</b><span>팀원 확인<em>오프라인 기여 {metrics.offlineOwned}건 · {metrics.offlineOwned
              ? metrics.offlineConfirmed > 0 ? `${metrics.confirmedNames.join('·') || '팀원'} 확인 완료` : `확인 대기 ${metrics.offlinePending}건`
              : '기록 없음'}</em></span></div>
          </div>
        </div>

        <div className="pf-footer">
          <span>{title}</span>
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
        <p>입력한 내용은 PDF에만 반영돼요. 이 화면을 나가면 초안은 사라져요.</p>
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
        <label>주요 기여<textarea name="portfolioAction" rows={4} value={draft?.action ?? suggestion}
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
        {!!chosen.length && <button type="button" onClick={clear}>선택 해제</button>}
      </div>
      <small>공유 전에 개인정보를 확인해 주세요. 페이지 주소를 숨기려면 인쇄 설정에서 머리글과 바닥글을 꺼 주세요.</small>
      {documentBody(false)}
      {typeof document !== 'undefined' && createPortal(<article className="tp-coord-print">{documentBody(true)}</article>, document.body)}
    </section>
  </div>
}
