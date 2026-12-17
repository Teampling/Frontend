import { useState } from 'react'
import type { FormEvent } from 'react'
import { createPortal, flushSync } from 'react-dom'
import type { Offline, Person, Save, Snapshot } from './api'
import { selectedEvidence } from './evidence'

const offlineStatus = { pending: '팀원 확인 대기', confirmed: '팀원 확인 완료', correction: '수정 요청' }

function OfflineForm({ people, save, saving, item, close }: {
  people: Person[]; save: Save; saving: boolean; item?: Offline; close?: () => void
}) {
  const [title, setTitle] = useState(item?.title ?? '')
  const [summary, setSummary] = useState(item?.summary ?? '')
  const [reviewer, setReviewer] = useState(item?.reviewer_id ?? '')
  const dirty = title !== (item?.title ?? '') || summary !== (item?.summary ?? '') || reviewer !== (item?.reviewer_id ?? '')
  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    void save(item ? `/offline/${item.id}` : '/offline', item ? 'PUT' : 'POST',
      item ? { title, summary, reviewer_id: reviewer, version: item.version } : { title, summary, reviewer_id: reviewer },
      false, item ? '기록을 수정하고 다시 확인을 요청했어요.' : '기록을 저장하고 확인을 요청했어요.',
    ).then(ok => { if (ok) close?.() })
  }
  return <form className="tp-coord-form" onSubmit={submit}>
    <label>한 일 제목<input disabled={saving} name="title" value={title} required maxLength={160}
      onChange={event => setTitle(event.target.value)} />
      <small className="tp-coord-count">{title.length}/160자</small></label>
    <label>확인해 줄 팀원<select disabled={saving} name="reviewer_id" value={reviewer} required
      onChange={event => setReviewer(event.target.value)}>
      <option value="">팀원 선택</option>{people.map(person => <option key={person.id} value={person.id}>{person.name}</option>)}
    </select></label>
    <label className="tp-coord-wide">한 일 내용<textarea disabled={saving} name="summary" value={summary} required maxLength={2000} rows={3}
      onChange={event => setSummary(event.target.value)} />
      <small className="tp-coord-count">{summary.length}/2000자</small></label>
    <div className="tp-coord-actions">
      <button disabled={saving || !people.length}>{item ? '수정하고 다시 팀원 확인 요청' : '저장하고 팀원 확인 요청'}</button>
      {close && <button type="button" onClick={() => {
        if (!dirty || window.confirm('작성 중인 내용이 사라져요. 편집을 닫을까요?')) close()
      }}>편집 취소</button>}
    </div>
  </form>
}

function OfflineReview({ item, save, saving }: { item: Offline; save: Save; saving: boolean }) {
  const [correcting, setCorrecting] = useState(false)
  const [correction, setCorrection] = useState('')
  const path = `/offline/${item.id}/review`
  function correct(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    void save(path, 'PATCH', { action: 'correct', version: item.version, correction }, false, '수정 요청을 보냈어요.')
  }
  return <div>
    <div className="tp-coord-actions">
      <button type="button" disabled={saving}
        onClick={() => void save(path, 'PATCH', { action: 'confirm', version: item.version }, false, '이 내용이 맞다고 확인했어요.')}>이 내용이 맞아요</button>
      <button type="button" aria-expanded={correcting} onClick={() => setCorrecting(!correcting)}>수정 요청</button>
    </div>
    {correcting && <form className="tp-coord-form" onSubmit={correct}>
      <label className="tp-coord-wide">수정할 내용<textarea name="correction" rows={3} required maxLength={2000} value={correction}
        onChange={event => setCorrection(event.target.value)} />
        <small className="tp-coord-count">{correction.length}/2000자</small></label>
      <button disabled={saving}>수정 요청 보내기</button>
    </form>}
  </div>
}

export function Portfolio({ projectName, data, memberId, save, saving }: {
  projectName: string; data: Snapshot; memberId: string; save: Save; saving: boolean
}) {
  const [selection, setSelection] = useState<Set<string>>(() => new Set())
  const [adding, setAdding] = useState(false)
  const [editing, setEditing] = useState<string>()
  const [printing, setPrinting] = useState(false)
  const peers = data.people.filter(person => person.id !== memberId)
  const name = (id: string) => data.people.find(person => person.id === id)?.name ?? '이전 팀원'
  const authored = data.evidence.filter(item => item.id.startsWith('work:'))
  const events = data.evidence.filter(item => !item.id.startsWith('work:'))
  const groups = [
    { title: '결과물', rows: events.filter(item => ['결과물 등록', '작업 파일 첨부'].includes(item.summary)) },
    { title: '검토', rows: events.filter(item => ['검토 요청', '검토 승인', '수정 요청'].includes(item.summary)) },
    { title: '담당 변경', rows: events.filter(item => ['담당 업무 인계', '담당 업무 인수'].includes(item.summary)) },
    { title: '직접 추가한 기록', rows: data.offline.filter(item => item.owner_id === memberId).map(item => ({
      id: `offline:${item.id}:${item.version}`, title: item.title, summary: `${offlineStatus[item.status]} · ${item.summary}`,
    })) },
  ].filter(group => group.rows.length)
  const rows = groups.flatMap(group => group.rows)
  const chosen = selectedEvidence(rows, selection)
  function print() {
    if (!chosen.length) return
    flushSync(() => setPrinting(true))
    try { window.print() } finally { setPrinting(false) }
  }
  return <section className="tp-coord-section">
    <h2>내가 한 일</h2>
    <h3>내보낼 기록 선택</h3>
    <p>선택한 기록만 인쇄하거나 PDF로 저장할 수 있어요. 공유 전 미리보기를 확인해 주세요.</p>
    {groups.length ? <>
      {groups.map(group => <section key={group.title} aria-label={group.title}>
        <h3>{group.title}</h3>
        <ul className="tp-coord-picks">{group.rows.map(row => <li key={row.id}>
          <label><input type="checkbox" checked={selection.has(row.id)} onChange={event => {
            const checked = event.target.checked
            setSelection(previous => {
              const next = new Set(previous)
              if (checked) next.add(row.id)
              else next.delete(row.id)
              return next
            })
          }} /><span><strong>{row.title}</strong><br />{row.summary}</span></label>
        </li>)}</ul>
      </section>)}
      <div className="tp-coord-actions">
        <button type="button" disabled={!chosen.length} onClick={print}>선택한 {chosen.length}개 인쇄 / PDF 저장</button>
        {!!selection.size && <button type="button" onClick={() => setSelection(new Set())}>선택 해제</button>}
      </div>
    </> : <p className="tp-coord-empty">아직 내보낼 결과물, 검토 또는 직접 추가한 기록이 없어요.</p>}
    {!!authored.length && <details>
      <summary>작성·담당 기록</summary>
      <p>할 일을 만들거나 맡은 기록은 완료한 결과를 뜻하지 않아 인쇄에 포함하지 않아요.</p>
      <ul className="tp-coord-list">{authored.map(item => <li key={item.id}>{item.title} · {item.summary}</li>)}</ul>
    </details>}
    <div className="tp-coord-actions"><button type="button" aria-expanded={adding} onClick={() => setAdding(open => !open)}>
      {adding ? '기록 추가 닫기' : '앱 밖에서 한 일 추가'}
    </button></div>
    {adding && (peers.length ? <OfflineForm people={peers} save={save} saving={saving} close={() => setAdding(false)} /> :
      <p className="tp-coord-empty">기록을 확인할 팀원이 프로젝트에 참여하면 추가할 수 있어요.</p>)}
    {!!data.offline.length && <>
      <h3>앱 밖에서 한 일</h3>
      <p>회의·조사처럼 앱에 기록이 남지 않은 일을 적고 팀원 확인을 받아요.</p>
      <ul className="tp-coord-list">{data.offline.map(item => {
        const own = item.owner_id === memberId
        return <li key={item.id} id={`coordination-${item.id}`} tabIndex={-1}>
          <h3>{item.title}</h3>
          <p>{offlineStatus[item.status]} · {own ? `확인 담당 ${name(item.reviewer_id)}` : `작성자 ${name(item.owner_id)}`}</p>
          <p className="tp-coord-text">{item.summary}</p>
          {item.correction && <p className="tp-coord-text">수정 요청 내용 · {item.correction}</p>}
          {own ? editing === item.id ?
            <OfflineForm key={item.version} item={item} people={peers} save={save} saving={saving} close={() => setEditing(undefined)} /> :
            <div className="tp-coord-actions">
              <button type="button" onClick={() => setEditing(item.id)}>편집</button>
              <button type="button" disabled={saving} onClick={() => {
                if (window.confirm('앱 밖에서 한 일 기록을 삭제할까요? 삭제하면 되돌릴 수 없어요.')) void save(`/offline/${item.id}?version=${item.version}`, 'DELETE', undefined, false, '기록을 삭제했어요.')
              }}>삭제</button>
            </div> : item.status === 'pending' && <OfflineReview key={item.version} item={item} save={save} saving={saving} />}
        </li>
      })}</ul>
    </>}
    {printing && createPortal(<article className="tp-coord-print">
      <h1>내가 한 일</h1>
      <p>{selectedEvidence([{ id: 'project', title: projectName, summary: '' }], new Set(['project']))[0].title}</p>
      <ul>{chosen.map(row => <li key={row.id}><h2>{row.title}</h2><p>{row.summary}</p></li>)}</ul>
    </article>, document.body)}
  </section>
}