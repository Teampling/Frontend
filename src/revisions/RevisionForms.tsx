import { useEffect, useRef, useState, type FormEvent } from 'react'
import type { WorkEvent } from '../api/work'
import type { Issue, IssueUpdate, NewIssue } from './api'
import { eventLabel } from './revisionEvents'

type Owner = { id: string; label: string }

function EventField({ events, label, selected, select }: {
  events: WorkEvent[]; label: string; selected: WorkEvent; select: (id: string) => void
}) {
  if (events.length === 1) return <small>{label} · {eventLabel(selected)}</small>
  return <label>{label}
    <select name="event" required value={selected.id} onChange={e => select(e.target.value)}>
      {events.map((event, index) => <option key={event.id} value={event.id}>
        {index ? `이전 ${index}` : '현재'} · {eventLabel(event)}
      </option>)}
    </select>
  </label>
}

function PageField({ source, page = 1 }: { source: WorkEvent; page?: number }) {
  return source.content_type === 'application/pdf' && <label>페이지
    <input key={source.id} name="page" type="number" min={1} max={100000} step={1} defaultValue={page} required />
  </label>
}

export type ChangeDraft = {
  target: string; reason: string; tracking: boolean; required: boolean
  sourceId: string; ownerId: string; page: string; region: string
}

export type ChangeFormProps = {
  events: WorkEvent[]; head: string; owners: Owner[]; requester: string; pending: boolean
  draft: ChangeDraft; edit: (patch: Partial<ChangeDraft>) => void
  save: (text: string, issue?: NewIssue) => Promise<boolean>; close: () => void
}

export function NewIssueForm({ events, head, owners, requester, pending, draft, edit, save, close }: ChangeFormProps) {
  const { tracking, required, sourceId, ownerId, reason, page, region } = draft
  const input = useRef<HTMLTextAreaElement>(null)
  const owner = owners.find(item => item.id === ownerId)
  const source = events.find(event => event.id === sourceId)
  const text = reason.trim()
  const ready = !pending && text && (!tracking || (source && owner && text.length <= 2000))
  const comment = tracking && !required
  useEffect(() => { input.current?.focus() }, [])
  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (!ready) return
    const issue = tracking && source && owner ? {
      source_event_id: source.id, expected_head_id: head, owner_id: owner.id, required,
      page: source.content_type === 'application/pdf' ? Number(page) : 1, region: region.trim() || '전체', requested_change: text,
    } : undefined
    if (await save(text, issue)) close()
  }
  return <form className="rv-form" aria-label="수정 요청하기" onSubmit={submit} onKeyDown={e => {
    if (e.nativeEvent.isComposing) return
    if (e.key === 'Escape') { e.stopPropagation(); if (!pending) close() }
  }}>
    <fieldset disabled={pending}>
      <label>수정할 내용<textarea ref={input} rows={3} maxLength={tracking ? 2000 : 4000} required
        value={reason} onChange={e => edit({ reason: e.target.value })} placeholder="무엇을 어떻게 고치면 좋을까요?" /></label>
      {owners.length > 0 || tracking ? <button type="button" className="rv-secondary" aria-expanded={tracking}
        onClick={() => edit({ tracking: !tracking })}>{tracking ? '페이지·위치 빼기' : '페이지·위치 추가'}</button>
        : <small>담당자가 없어 위치별 항목은 추가할 수 없어요. 요청자에게 수정할 내용을 보내세요.</small>}
      {tracking && <>
        <label>구분<select value={required ? 'required' : 'optional'} onChange={e => edit({ required: e.target.value === 'required' })}>
          <option value="required">필수 수정 · 해결 전 승인 불가</option>
          <option value="optional">의견 · 승인 가능</option>
        </select></label>
        <label>검토 대상<select name="event" required value={source?.id ?? ''} onChange={e => edit({ sourceId: e.target.value })}>
          <option value="" disabled>검토 대상 선택</option>
          {events.map((event, index) => <option key={event.id} value={event.id}>{index ? `이전 ${index}` : '현재'} · {eventLabel(event)}</option>)}
        </select></label>
        {!source && <small>이전 검토 대상을 사용할 수 없어요. 확인한 결과를 직접 선택하세요.</small>}
        {source?.content_type === 'application/pdf' && <label>페이지
          <input name="page" type="number" min={1} max={100000} step={1} value={page} required onChange={e => edit({ page: e.target.value })} />
        </label>}
        <label>위치<input name="region" maxLength={160} value={region} onChange={e => edit({ region: e.target.value })}
          placeholder="예: 오른쪽 상단 (비우면 전체)" /></label>
        {(owners.length !== 1 || !owner) && <label>수정 담당자<select required value={owner?.id ?? ''} onChange={e => edit({ ownerId: e.target.value })}>
          <option value="" disabled>담당자 선택</option>
          {owners.map(item => <option key={item.id} value={item.id}>{item.label}</option>)}
        </select></label>}
        {text.length > 2000 && <p role="alert">위치별 요청은 2,000자까지 보낼 수 있어요.</p>}
      </>}
      <p role="status">{tracking ? owner ? owner.label + '님에게' : '담당자를 선택하세요' : requester + '님에게'} · {comment
        ? '의견만 남기고 검토를 계속해요.' : '수정 요청을 보내면 검토가 끝나고 다시 작업할 수 있어요.'}</p>
      <div className="rv-actions">
        <button type="button" className="rv-secondary" onClick={close}>닫기</button>
        <button type="submit" disabled={!ready}>{comment ? '의견 보내기' : '수정 요청 보내기'}</button>
      </div>
    </fieldset>
  </form>
}

export function ResponseForm({ issue, events, pending, canAddMaterial, inline = false, save }: {
  issue: Issue; events: WorkEvent[]; pending: boolean; canAddMaterial: boolean; inline?: boolean; save: (data: IssueUpdate) => Promise<boolean>
}) {
  const [opened, setOpened] = useState(false)
  const [sourceId, select] = useState('')
  const first = events[0]
  const source = sourceId ? events.find(event => event.id === sourceId) : inline ? first : undefined
  if (!opened && (!inline || !first && !sourceId)) return first ? <button type="button" disabled={pending}
    onClick={() => { select(first.id); setOpened(true) }}>수정 결과 연결</button>
    : canAddMaterial && <p className="rv-hint">새 파일을 팀에 올리거나 결과를 등록한 다음 여기에 연결하세요.</p>
  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (!source || pending) return
    const data = new FormData(event.currentTarget)
    if (await save({
      action: 'respond', revision: issue.revision,
      response_event_id: source.id, response_page: Number(data.get('page') ?? 1),
      changed_location: String(data.get('location')).trim(),
    })) setOpened(false)
  }
  return <form className="rv-form" onSubmit={submit}>
    <fieldset disabled={pending} onChange={event => {
      if (inline && !sourceId && source && !(event.target instanceof HTMLSelectElement)) select(source.id)
    }}>
      {source ? <><EventField events={events} selected={source} select={select} label="수정 버전" />
        <PageField source={source} page={issue.response_page ?? issue.page} /></> : <p role="alert">선택한 결과를 찾을 수 없어요.
        {first && <button type="button" onClick={() => select(first.id)}>최신 결과 선택</button>}</p>}
      <label>변경 위치 및 내용<textarea name="location" rows={3} maxLength={400} required
        placeholder="예: 오른쪽 상단 범례에 단위를 추가했습니다." /></label>
      <div className="rv-actions">
        <button type="submit" disabled={!source}>수정 결과 제출</button>
        {!inline && <button type="button" className="rv-secondary" onClick={() => setOpened(false)}>취소</button>}
      </div>
    </fieldset>
  </form>
}
