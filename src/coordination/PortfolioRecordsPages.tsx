import type { ReactNode } from 'react'
import { padCount } from './caseStudy'
import type { Tone } from './caseStudy'
import { InlineText } from './InlineEdit'
import type { CardOverride, CorrectionNote, PortfolioModel, PortfolioSource } from './portfolioDocument'

type ContributionsProps = {
  model: PortfolioModel
  editable: boolean
  chosen: PortfolioSource['chosen']
  cards: Record<string, CardOverride>
  updateCard: (id: string, field: keyof CardOverride, value: string) => void
  remove: (id: string) => void
}

function StatusBadge({ tone, children }: { tone: Tone; children: ReactNode }) {
  return <span className={`pf-badge pf-badge-${tone}`}>{children}</span>
}

function correctionNote(note: CorrectionNote) {
  return <div className="pf-review">
    <div className="pf-rv-head"><span className="pf-rv-who">{note.who}</span><span className="pf-rv-status">{note.status}</span></div>
    <p className="pf-rv-quote">“{note.quote}”</p>
  </div>
}

export function PortfolioContributionsPage({ model, editable, chosen, cards, updateCard, remove }: ContributionsProps) {
  return <section className="pf-page" aria-label="2쪽 핵심 기여 상세">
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
        const summaryValue = contrib.summary || contrib.fallbackSummary
        const summaryRaw = custom.summary ?? summaryValue
        return <li className="pf-contrib-item" key={row.id}>
          <article className="pf-contrib pf-card">
            <div className="pf-c-main">
              <div className="pf-c-head">
                <span className="pf-c-idx">{contrib.idx}</span>
                <InlineText editable={editable} name={`card-title:${row.id}`} label="기여 제목" as="h3"
                  value={contrib.title} raw={titleRaw} onChange={next => updateCard(row.id, 'title', next)} maxLength={160}
                  editPlaceholder="기여 제목" />
                <StatusBadge tone={contrib.tone}>{contrib.badge}</StatusBadge>
                {editable && <button type="button" className="pf-remove" aria-label={`${row.title} 빼기`} onClick={() => remove(row.id)}>빼기</button>}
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
}

export function PortfolioHistoryPage({ model }: { model: PortfolioModel }) {
  return <section className="pf-page" aria-label="3쪽 협업 이력과 검증">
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
}
