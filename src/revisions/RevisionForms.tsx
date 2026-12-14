import { useState, type FormEvent } from 'react'
import type { WorkEvent } from '../api/work'
import type { Issue, IssueUpdate, NewIssue } from './api'
import { eventLabel } from './revisionEvents'

type Owner = { id: string; label: string }

function pageValue(data: FormData) {
  return Number(data.get('page'))
}

function EventField({ events, label }: { events: WorkEvent[]; label: string }) {
  return <label>{label}
    <select name="event" required defaultValue="">
      <option value="" disabled>활동 선택</option>
      {events.map(event => <option key={event.id} value={event.id}>{eventLabel(event)}</option>)}
    </select>
  </label>
}

export function NewIssueForm({ events, head, owners, pending, save }: {
  events: WorkEvent[]; head: string; owners: Owner[]; pending: boolean
  save: (data: NewIssue) => Promise<boolean>
}) {
  const [opened, setOpened] = useState(false)
  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const data = new FormData(event.currentTarget)
    if (await save({
      source_event_id: String(data.get('event')),
      expected_head_id: head,
      owner_id: String(data.get('owner')),
      page: pageValue(data),
      region: String(data.get('region')).trim(),
      requested_change: String(data.get('request')).trim(),
    })) setOpened(false)
  }
  if (!opened) return <button type="button" onClick={() => setOpened(true)}>수정 지적 등록</button>
  return <form className="rv-form" onSubmit={submit}>
    <EventField key={head} events={events} label="검토한 버전" />
    <label>수정 담당자
      <select name="owner" required defaultValue={owners.length === 1 ? owners[0].id : ''}>
        <option value="" disabled>담당자 선택</option>
        {owners.map(owner => <option key={owner.id} value={owner.id}>{owner.label}</option>)}
      </select>
    </label>
    <label>페이지<input name="page" type="number" min={1} max={100000} step={1} defaultValue={1} required /></label>
    <label>영역<input name="region" maxLength={160} required placeholder="예: 오른쪽 상단 범례" /></label>
    <label>요청 내용<textarea name="request" rows={3} maxLength={2000} required /></label>
    <div className="rv-actions">
      <button type="submit" disabled={pending}>지적 등록</button>
      <button type="button" className="rv-secondary" disabled={pending} onClick={() => setOpened(false)}>취소</button>
    </div>
  </form>
}

export function ResponseForm({ issue, events, pending, save }: {
  issue: Issue; events: WorkEvent[]; pending: boolean; save: (data: IssueUpdate) => Promise<boolean>
}) {
  const [opened, setOpened] = useState(false)
  if (!events.length) return <p className="rv-hint">활동에 새 결과나 첨부파일을 등록한 다음 여기에 연결하세요.</p>
  if (!opened) return <button type="button" onClick={() => setOpened(true)}>수정 결과 연결</button>
  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const data = new FormData(event.currentTarget)
    if (await save({
      action: 'respond', revision: issue.revision,
      response_event_id: String(data.get('event')),
      response_page: pageValue(data),
      changed_location: String(data.get('location')).trim(),
    })) setOpened(false)
  }
  return <form className="rv-form" onSubmit={submit}>
    <EventField events={events} label="수정 버전" />
    <label>수정된 페이지<input name="page" type="number" min={1} max={100000} step={1}
      defaultValue={issue.response_page ?? issue.page} required /></label>
    <label>변경 위치 및 내용<textarea name="location" rows={3} maxLength={400} required
      placeholder="예: 오른쪽 상단 범례에 단위를 추가했습니다." /></label>
    <div className="rv-actions">
      <button type="submit" disabled={pending}>수정 결과 제출</button>
      <button type="button" className="rv-secondary" disabled={pending} onClick={() => setOpened(false)}>취소</button>
    </div>
  </form>
}
