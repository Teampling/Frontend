import type { ReactNode } from 'react'
import { padCount } from './caseStudy'
import { InlineBlock, InlineText } from './InlineEdit'
import type { PortfolioEdits, PortfolioModel } from './portfolioDocument'

type OverviewProps = Pick<PortfolioEdits, 'context' | 'draft' | 'titleOverride'> & {
  model: PortfolioModel
  editable: boolean
  setTitleOverride: (next: string) => void
  setContext: (next: string) => void
  edit: (field: 'action' | 'result', value: string) => void
}

function offlineSummary(metrics: PortfolioModel['metrics']) {
  if (!metrics.offlineOwned) return '직접 기록한 오프라인 기여가 없습니다.'
  const parts: ReactNode[] = []
  if (metrics.offlineConfirmed > 0) parts.push(<span key="confirmed"><span className="pf-okbadge">{(metrics.confirmedNames.join('·') || '팀원')} 확인 완료</span>{metrics.offlineOwned > metrics.offlineConfirmed ? ' · ' : ''}</span>)
  if (metrics.offlinePending > 0) parts.push(<span key="pending">확인 대기 {metrics.offlinePending}건{metrics.offlineCorrection > 0 ? ' · ' : ''}</span>)
  if (metrics.offlineCorrection > 0) parts.push(<span key="correction">수정 요청 {metrics.offlineCorrection}건</span>)
  return parts
}

function ContributionMetrics({ model }: { model: PortfolioModel }) {
  const { metrics } = model
  return <>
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
        <div className="pf-m-sub">{offlineSummary(metrics)}</div>
      </div>
    </div>
  </>
}

export function PortfolioOverviewPage({
  model, editable, titleOverride, context, draft, setTitleOverride, setContext, edit,
}: OverviewProps) {
  const { authorName } = model
  const titleRaw = titleOverride ?? model.title
  const actionRaw = draft?.action ?? model.suggestion
  const resultRaw = draft?.result ?? ''

  return <section className="pf-page" aria-label="1쪽 개요와 기여 지표">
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

    <ContributionMetrics model={model} />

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
}
