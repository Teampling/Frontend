import { useState } from 'react'
import type { FormEvent } from 'react'
import { createPortal, flushSync } from 'react-dom'
import type { Offline, Person, Save, Snapshot } from './api'
import { selectedEvidence } from './evidence'

const offlineStatus = { pending: '확인 대기', confirmed: '팀원 확인', correction: '수정 요청' }

function OfflineForm({ people, save, saving, item, close }: {
  people: Person[]; save: Save; saving: boolean; item?: Offline; close?: () => void
}) {
  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const form = event.currentTarget
    const values = Object.fromEntries(new FormData(form))
    void save(item ? `/offline/${item.id}` : '/offline', item ? 'PUT' : 'POST',
      item ? { ...values, version: item.version } : values,
    ).then(ok => { if (ok) { form.reset(); close?.() } })
  }
  return <form className="tp-coord-form" onSubmit={submit}>
    <label>기여 제목<input disabled={saving} name="title" defaultValue={item?.title} required maxLength={160} /></label>
    <label>확인할 팀원<select disabled={saving} name="reviewer_id" defaultValue={item?.reviewer_id ?? ''} required>
      <option value="">팀원 선택</option>{people.map(person => <option key={person.id} value={person.id}>{person.name}</option>)}
    </select></label>
    <label className="tp-coord-wide">기여 내용<textarea disabled={saving} name="summary" defaultValue={item?.summary} required maxLength={2000} rows={3} /></label>
    <div className="tp-coord-actions">
      <button disabled={saving || !people.length}>{item ? '수정하고 다시 확인 요청' : '기여 저장 및 확인 요청'}</button>
      {close && <button type="button" onClick={close}>편집 취소</button>}
    </div>
  </form>
}

function OfflineReview({ item, save, saving }: { item: Offline; save: Save; saving: boolean }) {
  const [correcting, setCorrecting] = useState(false)
  const path = `/offline/${item.id}/review`
  function correct(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const correction = new FormData(event.currentTarget).get('correction')
    void save(path, 'PATCH', { action: 'correct', version: item.version, correction })
  }
  return <div>
    <div className="tp-coord-actions">
      <button type="button" disabled={saving} onClick={() => void save(path, 'PATCH', { action: 'confirm', version: item.version })}>기여 확인</button>
      <button type="button" aria-expanded={correcting} onClick={() => setCorrecting(!correcting)}>수정 요청</button>
    </div>
    {correcting && <form className="tp-coord-form" onSubmit={correct}>
      <label className="tp-coord-wide">수정할 내용<textarea name="correction" rows={3} required maxLength={2000} /></label>
      <button disabled={saving}>수정 요청 보내기</button>
    </form>}
  </div>
}

export function Portfolio({ projectName, data, memberId, save, saving }: {
  projectName: string; data: Snapshot; memberId: string; save: Save; saving: boolean
}) {
  const [selection, setSelection] = useState<Set<string>>(() => new Set())
  const [editing, setEditing] = useState<string>()
  const [printing, setPrinting] = useState(false)
  const peers = data.people.filter(person => person.id !== memberId)
  const name = (id: string) => data.people.find(person => person.id === id)?.name ?? '이전 팀원'
  const rows = [
    ...data.evidence,
    ...data.offline.filter(item => item.owner_id === memberId).map(item => ({
      id: `offline:${item.id}:${item.version}`, title: item.title, summary: `${offlineStatus[item.status]} · ${item.summary}`,
    })),
  ]
  const chosen = selectedEvidence(rows, selection)
  function print() {
    if (!chosen.length) return
    flushSync(() => setPrinting(true))
    try { window.print() } finally { setPrinting(false) }
  }
  return <section className="tp-coord-section">
    <h2>내 기여 포트폴리오</h2>
    <p>내가 작성하거나 맡은 작업과 직접 남긴 결과물·검토 활동이 자동으로 모여요.</p>
    <h3>오프라인 기여 추가</h3>
    {peers.length ? <OfflineForm people={peers} save={save} saving={saving} /> :
      <p className="tp-coord-empty">기여 내용을 확인할 팀원이 프로젝트에 참여하면 기록을 추가할 수 있어요.</p>}
    {!!data.offline.length && <>
      <h3>오프라인 기여 확인</h3>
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
                if (window.confirm('이 오프라인 기여 기록을 삭제할까요?')) void save(`/offline/${item.id}?version=${item.version}`, 'DELETE')
              }}>삭제</button>
            </div> : item.status === 'pending' && <OfflineReview key={item.version} item={item} save={save} saving={saving} />}
        </li>
      })}</ul>
    </>}
    <h3>내보낼 기록 선택</h3>
    <p>선택한 기록만 인쇄하거나 인쇄 창에서 PDF로 저장할 수 있어요. 공유하기 전에 미리보기의 내용을 확인해 주세요.</p>
    {rows.length ? <>
      <ul className="tp-coord-picks">{rows.map(row => <li key={row.id}>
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
      <div className="tp-coord-actions">
        <button type="button" disabled={!chosen.length} onClick={print}>선택한 {chosen.length}개 인쇄 / PDF 저장</button>
        {!!selection.size && <button type="button" onClick={() => setSelection(new Set())}>선택 해제</button>}
      </div>
    </> : <p className="tp-coord-empty">아직 내보낼 기여 기록이 없어요.</p>}
    {printing && createPortal(<article className="tp-coord-print">
      <h1>기여 포트폴리오</h1>
      <p>{selectedEvidence([{ id: 'project', title: projectName, summary: '' }], new Set(['project']))[0].title}</p>
      <ul>{chosen.map(row => <li key={row.id}><h2>{row.title}</h2><p>{row.summary}</p></li>)}</ul>
    </article>, document.body)}
  </section>
}