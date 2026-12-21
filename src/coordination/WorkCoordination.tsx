import { useLayoutEffect, useRef, useState } from 'react'
import type { FormEvent } from 'react'
import type { Request, Save, Snapshot } from './api'
import { formatKoreanDate } from '../tasks/taskDates'
import { helpOwnership } from './routes'

const requestLabel = { help: '도움 요청', transfer: '담당 변경 요청' }
const requestStatus = { pending: '응답 대기', accepted: '수락', declined: '거절', cancelled: '취소', stale: '만료' }

type WorkProps = { data: Snapshot; projectId: string; save: Save; saving: boolean }

export function RequestComposer({ data, memberId, workId, save, saving, formId = 'coordination-compose' }: {
  data: { people: Snapshot['people']; works: Pick<Snapshot['works'][number], 'id' | 'state' | 'assignee_ids'>[] }
  memberId: string; workId: string; save: Save; saving: boolean; formId?: string
}) {
  const [kind, setKind] = useState<Request['kind']>('help')
  const [recipientId, setRecipientId] = useState('')
  // Draft text lives in state, so changing the recipient, work, or kind never wipes it.
  const [fields, setFields] = useState({ progress: '', working_material: '', next_availability: '', remaining: '' })
  const peers = data.people.filter(person => person.id !== memberId)
  const openWorks = data.works.filter(work => work.id === workId && work.state !== 'done')
  const assigned = openWorks.filter(work => work.assignee_ids.includes(memberId))
  const works = kind === 'help' ? openWorks : assigned.filter(work => peers.some(person => !work.assignee_ids.includes(person.id)))
  const activeWork = works.find(work => work.id === workId)
  const people = peers.filter(person => kind === 'help' || !activeWork?.assignee_ids.includes(person.id))
  const ready = Boolean(activeWork && people.some(person => person.id === recipientId))
  const unavailable = kind === 'transfer' && !assigned.length ? '현재 맡은 일이 없어 담당을 변경할 수 없어요.'
    : !peers.length ? '요청을 받을 다른 팀원이 없어요.'
      : !works.length ? kind === 'transfer' ? '담당 변경을 받아 줄 팀원이 있는 할 일이 없어요.' : '도움을 요청할 미완료 할 일이 없어요.' : ''
  const field = (name: keyof typeof fields, label: string, maxLength: number, rows?: number) =>
    <label><span>{label} <span className="tp-coord-required" aria-hidden="true">*</span></span>{rows
      ? <textarea disabled={saving} name={name} rows={rows} required maxLength={maxLength} value={fields[name]}
          onChange={event => setFields({ ...fields, [name]: event.target.value })} />
      : <input disabled={saving} name={name} required maxLength={maxLength} value={fields[name]}
          onChange={event => setFields({ ...fields, [name]: event.target.value })} />}
      <small className="tp-coord-count">{fields[name].length}/{maxLength}자</small></label>

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (!ready || saving) return
    const input = kind === 'help'
      ? { remaining: fields.remaining, work_id: workId, recipient_id: recipientId, kind }
      : { ...fields, work_id: workId, recipient_id: recipientId, kind }
    void save('/requests', 'POST', input, false,
      kind === 'help' ? '도움 요청을 보냈어요.' : '담당 변경 요청을 보냈어요.').then(ok => {
      if (ok) {
        setFields({ progress: '', working_material: '', next_availability: '', remaining: '' })
        setRecipientId('')
      }
    })
  }

  return <form id={formId} tabIndex={-1} className="tp-coord-form" onSubmit={submit}>
    <label>요청 종류<select disabled={saving} value={kind} onChange={event => {
      setKind(event.target.value === 'transfer' ? 'transfer' : 'help')
      setRecipientId('')
    }}><option value="help">도움 요청</option><option value="transfer">담당 변경 요청</option></select></label>
    {unavailable ? <p className="tp-coord-wide">{unavailable}</p> : <>
      {activeWork && <label>받는 팀원<select disabled={saving} required value={ready ? recipientId : ''} onChange={event => setRecipientId(event.target.value)}>
        <option value="">팀원 선택</option>{people.map(person => <option key={person.id} value={person.id}>{person.name}</option>)}
      </select></label>}
      {ready && <div className="tp-coord-wide tp-request-fields">
        {kind === 'transfer' && <>
          {field('progress', '진행 상황', 2000, 2)}
          {field('working_material', '작업 파일 위치 또는 링크', 2000)}
          {field('next_availability', '다음 응답 가능 시간', 160)}
        </>}
        {field('remaining', kind === 'help' ? '도움이 필요한 내용' : '남은 작업', 2000, 3)}
        <p className="tp-coord-wide">{kind === 'help'
          ? '도움을 수락해도 담당자는 바뀌지 않아요.'
          : '상대방이 수락하면 담당자가 상대방으로 바뀌어요.'}</p>
      </div>}
      {ready && <button disabled={saving}>{kind === 'help' ? '도움 요청 보내기' : '담당 변경 요청 보내기'}</button>}
    </>}
  </form>
}

export function Requests({ data, memberId, workId, compose, save, saving }: WorkProps & {
  memberId: string; workId: string; compose?: boolean
}) {
  const [composing, setComposing] = useState(Boolean(compose))
  const [decisionFocus, setDecisionFocus] = useState<{ id: string; button: HTMLButtonElement }>()
  const heading = useRef<HTMLHeadingElement>(null)
  useLayoutEffect(() => {
    if (saving || !decisionFocus) return
    if (document.activeElement === decisionFocus.button || document.activeElement === document.body) {
      const target = document.getElementById(`coordination-${decisionFocus.id}`) ?? heading.current
      target?.focus({ preventScroll: true })
    }
    setDecisionFocus(undefined)
  }, [decisionFocus, saving])
  const works = new Map(data.works.map(work => [work.id, work]))
  const people = new Map(data.people.map(person => [person.id, person.name]))
  const name = (id: string) => people.get(id) ?? '이전 팀원'
  const incoming = (item: Request) => item.recipient_id === memberId
  const mine = data.requests.filter(item => item.work_id === workId && (incoming(item) || item.sender_id === memberId))
  const pending = mine.filter(item => incoming(item) && item.status === 'pending')
  const activeHelp = (item: Request) => {
    const work = works.get(item.work_id)
    return incoming(item) && item.kind === 'help' && item.status === 'accepted' && work && work.state !== 'done'
  }
  const accepted = mine.filter(activeHelp)
  const history = mine.filter(item => !(incoming(item) && item.status === 'pending') && !activeHelp(item))
  function row(item: Request) {
    const work = works.get(item.work_id)
    const ownership = helpOwnership((work?.assignee_ids ?? []).flatMap(id => people.get(id) ?? []))
    const decide = (action: 'accept' | 'decline' | 'cancel', button: HTMLButtonElement) => {
      setDecisionFocus({ id: item.id, button })
      const message = action === 'cancel' ? '요청을 취소했어요.'
        : action === 'decline' ? '요청을 거절했어요.'
          : item.kind === 'transfer' ? '담당 변경을 수락했어요. 이제 내가 담당자예요.' : '도움 요청을 수락했어요.'
      void save(`/requests/${item.id}`, 'PATCH', { action }, action === 'accept' && item.kind === 'transfer', message)
    }
    const note = <dl>{item.kind === 'transfer' && <>
      <dt>진행 상황</dt><dd>{item.progress}</dd>
      <dt>작업 자료</dt><dd>{item.working_material}</dd>
      <dt>다음 응답 가능 시간</dt><dd>{item.next_availability}</dd>
    </>}<dt>{item.kind === 'help' ? '도움이 필요한 내용' : '남은 작업'}</dt><dd>{item.remaining}</dd></dl>
    return <li key={item.id} id={`coordination-${item.id}`} tabIndex={-1}>
      <p>{requestLabel[item.kind]} · {requestStatus[item.status]} · {incoming(item) ? `보낸 사람 ${name(item.sender_id)}` : `받는 사람 ${name(item.recipient_id)}`}
        {item.created_at && <> · <time dateTime={item.created_at}>{formatKoreanDate(item.created_at, { time: true })}에 보냈어요</time></>}</p>
      {activeHelp(item) && <p>{ownership}</p>}
      {item.status === 'pending' || item.kind === 'help'
        ? <div className="tp-request-note">{note}</div>
        : <details className="tp-request-note"><summary>지난 담당 변경 내용 보기</summary>{note}</details>}
      {item.status === 'pending' && incoming(item) && <p>{item.kind === 'transfer'
        ? '수락하면 담당자가 나로 바뀌어요. 할 일이 완료되거나 담당자가 바뀌면 이 요청은 만료돼요.'
        : `${ownership} 할 일이 완료되면 이 요청은 만료돼요.`}</p>}
      {item.status === 'pending' && <div className="tp-coord-actions">{incoming(item) ? <>
        <button type="button" disabled={saving} onClick={e => decide('accept', e.currentTarget)}>수락</button>
        <button type="button" disabled={saving} onClick={e => decide('decline', e.currentTarget)}>거절</button>
      </> : <button type="button" disabled={saving} onClick={e => decide('cancel', e.currentTarget)}>요청 취소</button>}</div>}
    </li>
  }
  return <section className="tp-coord-section">
    <h3 ref={heading} tabIndex={-1}>팀원 요청</h3>
    {!!pending.length && <strong>나에게 온 요청 {pending.length}개</strong>}
    {pending.length ? <ul className="tp-coord-list">{pending.map(row)}</ul> : null}
    {!!accepted.length && <><h3>도와주기로 한 일</h3><ul className="tp-coord-list">{accepted.map(row)}</ul></>}
    {works.get(workId)?.state !== 'done' && <>
    <div className="tp-coord-actions"><button type="button" disabled={saving} aria-expanded={composing} onClick={() => setComposing(open => !open)}>{composing ? '새 요청 닫기' : '새 요청 보내기'}</button></div>
    {composing && <RequestComposer {...{ data, memberId, workId, save, saving }} />}
    </>}
    {!!history.length && <h3>보낸 요청과 지난 요청</h3>}
    {history.length ? <ul className="tp-coord-list">{history.map(row)}</ul> : null}
  </section>
}
