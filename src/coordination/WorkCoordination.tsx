import { useLayoutEffect, useRef, useState } from 'react'
import type { FormEvent } from 'react'
import type { Request, Save, Snapshot, Work } from './api'
import { formatKoreanDate } from '../tasks/taskDates'
import { helpOwnership, originalWorkUrl } from './routes'

const requestLabel = { help: '도움 요청', transfer: '인계 제안' }
const requestStatus = { pending: '응답 대기', accepted: '수락', declined: '거절', cancelled: '취소', stale: '만료' }

type WorkProps = { data: Snapshot; projectId: string; save: Save; saving: boolean }

export function Dependencies({ data, projectId, save, saving }: WorkProps) {
  const [workId, setWorkId] = useState('')
  const [upstream, setUpstream] = useState('')
  const works = new Map(data.works.map(work => [work.id, work]))
  const people = new Map(data.people.map(person => [person.id, person.name]))
  const dependencies = new Map<string, string[]>()
  for (const edge of data.dependencies) {
    const list = dependencies.get(edge.work_id) ?? []
    list.push(edge.upstream_id)
    dependencies.set(edge.work_id, list)
  }
  const editable = data.works.filter(work => work.can_edit_dependencies)
  const downstreams = data.works.filter(work => dependencies.has(work.id))
  const downstreamOptions = editable.filter(work => work.id !== upstream && !dependencies.get(work.id)?.includes(upstream))
  const link = (work: Work) => <a href={originalWorkUrl(projectId, work.id)}>{work.title}</a>
  function add(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (!works.has(upstream) || !downstreamOptions.some(work => work.id === workId)) return
    void save(`/dependencies/${workId}/${upstream}`, 'PUT', undefined, false, '할 일 순서를 연결했어요.').then(ok => { if (ok) setWorkId('') })
  }
  return <section className="tp-coord-section">
    <h2>먼저 끝낼 일</h2>
    <p>먼저 끝내야 다음 일을 시작할 수 있는 순서를 연결해요. 기다리는 할 일은 먼저 끝낼 일이 완료되면 진행할 수 있어요.</p>
    {downstreams.length ? <ul className="tp-coord-list">
      {downstreams.map(work => <li key={work.id}>
        <h3>{link(work)} 전에 끝낼 일</h3>
        <p className={work.overdue || work.blocked ? 'tp-coord-attention' : ''}>
          {[work.state === 'done' ? '완료' : work.blocked ? '먼저 끝낼 일 대기' : '진행 가능',
            work.overdue ? '기한 지남' : '', `마감 ${formatKoreanDate(work.end_date)}`].filter(Boolean).join(' · ')}
        </p>
        <ul className="tp-coord-edges">
          {dependencies.get(work.id)?.map(id => {
            const first = works.get(id)
            return first && <li key={id}>
              {link(first)} · {first.state === 'done' ? '완료' : `담당 ${first.assignee_ids.flatMap(id => people.get(id) ?? []).join(', ') || '미배정'}`}
              {work.can_edit_dependencies && <button type="button" disabled={saving}
                aria-label={`${work.title}의 먼저 끝낼 일 ${first.title} 연결 해제`}
                onClick={() => void save(`/dependencies/${work.id}/${id}`, 'DELETE', undefined, false, '할 일 순서 연결을 해제했어요.')}>연결 해제</button>}
            </li>
          })}
        </ul>
      </li>)}
    </ul> : <p className="tp-coord-empty">먼저 끝낼 일로 연결된 할 일이 없어요.</p>}
    {!!editable.length && data.works.length > 1 && <form className="tp-coord-form" onSubmit={add}>
      <label>먼저 끝낼 할 일 선택<select required disabled={saving} value={upstream} onChange={event => { setUpstream(event.target.value); setWorkId('') }}>
        <option value="">할 일 선택</option>{data.works.map(work => <option key={work.id} value={work.id}>{work.title}</option>)}
      </select></label>
      <label>그다음 할 일 선택<select required disabled={saving || !upstream || !downstreamOptions.length} value={workId} onChange={event => setWorkId(event.target.value)}>
        <option value="">할 일 선택</option>{upstream && downstreamOptions.map(work => <option key={work.id} value={work.id}>{work.title}</option>)}
      </select></label>
      {upstream && !downstreamOptions.length && <p>이 일 다음에 연결할 수 있는 할 일이 없어요.</p>}
      {works.has(upstream) && works.has(workId) && <p className="tp-coord-wide">{works.get(workId)?.title} 전에 끝낼 일: {works.get(upstream)?.title}</p>}
      <button disabled={saving || !works.has(upstream) || !downstreamOptions.some(work => work.id === workId)}>할 일 순서 연결</button>
    </form>}
  </section>
}

function RequestComposer({ data, memberId, initialWorkId, save, saving }: Omit<WorkProps, 'projectId'> & {
  memberId: string; initialWorkId?: string
}) {
  const [kind, setKind] = useState<Request['kind']>('help')
  const [workId, setWorkId] = useState(initialWorkId ?? '')
  const [recipientId, setRecipientId] = useState('')
  // Draft text lives in state, so changing the recipient, work, or kind never wipes it.
  const [fields, setFields] = useState({ progress: '', working_material: '', next_availability: '', remaining: '' })
  const peers = data.people.filter(person => person.id !== memberId)
  const openWorks = data.works.filter(work => work.state !== 'done')
  const assigned = openWorks.filter(work => work.assignee_ids.includes(memberId))
  const works = kind === 'help' ? openWorks : assigned.filter(work => peers.some(person => !work.assignee_ids.includes(person.id)))
  const activeWork = works.find(work => work.id === workId)
  const people = peers.filter(person => kind === 'help' || !activeWork?.assignee_ids.includes(person.id))
  const ready = Boolean(activeWork && people.some(person => person.id === recipientId))
  const unavailable = kind === 'transfer' && !assigned.length ? '현재 맡은 일이 없어 넘길 수 없어요.'
    : !peers.length ? '요청을 받을 다른 팀원이 없어요.'
      : !works.length ? kind === 'transfer' ? '인계를 받을 수 있는 팀원이 있는 할 일이 없어요.' : '도움을 요청할 미완료 할 일이 없어요.' : ''
  const field = (name: keyof typeof fields, label: string, maxLength: number, rows?: number) =>
    <label>{label}{rows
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
      kind === 'help' ? '도움 요청을 보냈어요.' : '인계 제안을 보냈어요.').then(ok => {
      if (ok) {
        setFields({ progress: '', working_material: '', next_availability: '', remaining: '' })
        setRecipientId('')
      }
    })
  }

  return <form id="coordination-compose" tabIndex={-1} className="tp-coord-form" onSubmit={submit}>
    <label>요청 종류<select disabled={saving} value={kind} onChange={event => {
      setKind(event.target.value === 'transfer' ? 'transfer' : 'help')
      setWorkId(''); setRecipientId('')
    }}><option value="help">도움 요청</option><option value="transfer">인계 제안</option></select></label>
    {unavailable ? <p className="tp-coord-wide">{unavailable}</p> : <>
      <label>할 일<select disabled={saving} required value={activeWork?.id ?? ''} onChange={event => {
        setWorkId(event.target.value); setRecipientId('')
      }}>
        <option value="">할 일 선택</option>{works.map(work => <option key={work.id} value={work.id}>{work.title}</option>)}
      </select></label>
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
      {ready && <button disabled={saving}>{kind === 'help' ? '도움 요청 보내기' : '인계 제안 보내기'}</button>}
    </>}
  </form>
}

export function Requests({ data, projectId, memberId, initialWorkId, save, saving }: WorkProps & {
  memberId: string; initialWorkId?: string
}) {
  const [composing, setComposing] = useState(Boolean(initialWorkId))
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
  const mine = data.requests.filter(item => incoming(item) || item.sender_id === memberId)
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
          : item.kind === 'transfer' ? '인계를 수락했어요. 이제 내가 담당자예요.' : '도움 요청을 수락했어요.'
      void save(`/requests/${item.id}`, 'PATCH', { action }, action === 'accept' && item.kind === 'transfer', message)
    }
    const note = <dl>{item.kind === 'transfer' && <>
      <dt>진행 상황</dt><dd>{item.progress}</dd>
      <dt>작업 자료</dt><dd>{item.working_material}</dd>
      <dt>다음 응답 가능 시간</dt><dd>{item.next_availability}</dd>
    </>}<dt>{item.kind === 'help' ? '도움이 필요한 내용' : '남은 작업'}</dt><dd>{item.remaining}</dd></dl>
    return <li key={item.id} id={`coordination-${item.id}`} tabIndex={-1}>
      <h3><a href={originalWorkUrl(projectId, item.work_id)}>{work?.title ?? '할 일'}</a></h3>
      <p>{requestLabel[item.kind]} · {requestStatus[item.status]} · {incoming(item) ? `보낸 사람 ${name(item.sender_id)}` : `받는 사람 ${name(item.recipient_id)}`}
        {item.created_at && <> · <time dateTime={item.created_at}>{formatKoreanDate(item.created_at, { time: true })}에 보냈어요</time></>}</p>
      {activeHelp(item) && <p>{ownership} 위의 링크로 원래 할 일을 열 수 있어요.</p>}
      {item.status === 'pending'
        ? <div className="tp-request-note">{note}</div>
        : <details className="tp-request-note"><summary>요청 내용 보기</summary>{note}</details>}
      {item.status === 'pending' && incoming(item) && <p>{item.kind === 'transfer'
        ? '수락하면 담당자가 나로 바뀌어요. 할 일이 완료되거나 담당자가 바뀌면 이 제안은 만료돼요.'
        : `${ownership} 할 일이 완료되면 이 요청은 만료돼요.`}</p>}
      {item.status === 'pending' && <div className="tp-coord-actions">{incoming(item) ? <>
        <button type="button" disabled={saving} onClick={e => decide('accept', e.currentTarget)}>수락</button>
        <button type="button" disabled={saving} onClick={e => decide('decline', e.currentTarget)}>거절</button>
      </> : <button type="button" disabled={saving} onClick={e => decide('cancel', e.currentTarget)}>요청 취소</button>}</div>}
    </li>
  }
  return <section className="tp-coord-section">
    <h2 ref={heading} tabIndex={-1}>나에게 온 요청 {pending.length}개</h2>
    {pending.length ? <ul className="tp-coord-list">{pending.map(row)}</ul> : <p className="tp-coord-empty">답할 요청이 없어요.</p>}
    {!!accepted.length && <><h2>도와주기로 한 일</h2><ul className="tp-coord-list">{accepted.map(row)}</ul></>}
    <div className="tp-coord-actions"><button type="button" aria-expanded={composing} onClick={() => setComposing(open => !open)}>{composing ? '새 요청 닫기' : '새 요청'}</button></div>
    {composing && <RequestComposer {...{ data, memberId, initialWorkId, save, saving }} />}
    <h2>보낸 요청과 지난 요청</h2>
    {history.length ? <ul className="tp-coord-list">{history.map(row)}</ul> : <p className="tp-coord-empty">보낸 요청이나 지난 요청이 없어요.</p>}
  </section>
}
