import { useLayoutEffect, useRef, useState } from 'react'
import type { ReactNode } from 'react'
import { createPortal } from 'react-dom'
import { registerPortfolioNavigationGuard } from '../app/useHashRoute'
import { Brand } from '../shared/ui/Icon'
import { contributionStory, portfolioText } from './evidence'
import type { Evidence } from './evidence'

type Props = {
  projectName: string; projectRole?: string; description?: string; period?: string; chosen: Evidence[]; saving: boolean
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

export function PortfolioBuilder({ projectName, projectRole, description, period, chosen, remove, clear, saving, children }: Props) {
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
  const story = [
    ['맡은 역할', portfolioText(role)],
    ['주요 기여', changed ? suggestion : portfolioText(draft?.action ?? suggestion)],
    ['결과와 변화', changed ? '' : portfolioText(draft?.result ?? '')],
  ]

  // Only the masked document is shared by the preview and the browser's print shortcut.
  function documentBody(print: boolean) {
    if (!chosen.length) return <p>내보낼 기록을 선택하면 여기에 초안이 표시돼요.</p>
    return <div className="portfolio-sheet">
      <header>
        <div className="portfolio-masthead"><Brand /><span>프로젝트 포트폴리오</span></div>
        <h2>{portfolioText(projectName) || '프로젝트'}</h2>
        <div className="portfolio-byline">{[dates === period && dates, portfolioText(author)].filter(Boolean).join('  ·  ')}</div>
        {portfolioText(context) && <p>{portfolioText(context)}</p>}
      </header>
      {story.map(([label, text]) => text && <section key={label}><h3>{label}</h3><p>{text}</p></section>)}
      <h3>활동 기록</h3>
      <ul>{chosen.map(row => <li key={row.id}>
        <div><strong>{row.title}</strong><p>{row.summary}</p></div>
        {!print && <button type="button" aria-label={`${row.title} 빼기`} onClick={() => remove(row.id)}>빼기</button>}
      </li>)}</ul>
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
          placeholder="실제로 만든 결과물이나 확인할 수 있는 변화를 적어 주세요." /></label>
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
