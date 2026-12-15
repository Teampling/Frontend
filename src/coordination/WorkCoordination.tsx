import { useState } from 'react'
import type { FormEvent } from 'react'
import type { Request, Save, Snapshot } from './api'

const requestLabel = { help: '도움 요청', transfer: '인계 제안' }
const requestStatus = { pending: '응답 대기', accepted: '수락', declined: '거절', cancelled: '취소', stale: '만료' }
const dateFormat = new Intl.DateTimeFormat('ko-KR', { dateStyle: 'medium', timeZone: 'Asia/Seoul' })

export function Dependencies({ data, save, saving }: { data: Snapshot; save: Save; saving: boolean }) {
  const [workId, setWorkId] = useState('')
  const [upstream, setUpstream] = useState('')
  const works = new Map(data.works.map(work => [work.id, work]))
  const dependencies = new Map<string, string[]>()
  for (const edge of data.dependencies) {
    const list = dependencies.get(edge.work_id) ?? []
    list.push(edge.upstream_id)
    dependencies.set(edge.work_id, list)
  }
  const editable = data.works.filter(work => work.can_edit_dependencies)
  const downstreams = data.works.filter(work => dependencies.has(work.id))
  const upstreamOptions = data.works.filter(work => work.id !== workId && !dependencies.get(workId)?.includes(work.id))
  function add(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    void save(`/dependencies/${workId}/${upstream}`, 'PUT').then(ok => { if (ok) setUpstream('') })
  }
  return <section className="tp-coord-section">
    <h2>선행 작업</h2>
    <p>먼저 끝나야 하는 일을 연결하면 진행을 막고 있는 작업과 기한이 지난 후속 작업을 볼 수 있어요.</p>
    {!!editable.length && <form className="tp-coord-form" onSubmit={add}>
      <label>후속 작업<select required value={workId} onChange={event => { setWorkId(event.target.value); setUpstream('') }}>
        <option value="">작업 선택</option>{editable.map(work => <option key={work.id} value={work.id}>{work.title}</option>)}
      </select></label>
      <label>선행 작업<select required disabled={!works.has(workId)} value={upstream} onChange={event => setUpstream(event.target.value)}>
        <option value="">작업 선택</option>{upstreamOptions.map(work => <option key={work.id} value={work.id}>{work.title}</option>)}
      </select></label>
      <button disabled={saving || !editable.some(work => work.id === workId) || !upstreamOptions.some(work => work.id === upstream)}>
        선행 작업 추가
      </button>
    </form>}
    {downstreams.length ? <ul className="tp-coord-list">
      {downstreams.map(work => <li key={work.id}>
        <h3>{work.title}</h3>
        <p className={work.overdue || work.blocked ? 'tp-coord-attention' : ''}>
          {[work.state === 'done' ? '완료' : work.blocked ? '선행 작업 대기' : '진행 가능',
            work.overdue ? '기한 지남' : '', `마감 ${dateFormat.format(new Date(work.end_date))}`].filter(Boolean).join(' · ')}
        </p>
        <ul className="tp-coord-edges">
          {dependencies.get(work.id)?.map(id => <li key={id}>
            <span>{works.get(id)?.title} · {works.get(id)?.state === 'done' ? '완료' : '미완료'}</span>
            {work.can_edit_dependencies && <button type="button" disabled={saving}
              aria-label={`${work.title}의 선행 작업 ${works.get(id)?.title} 연결 해제`}
              onClick={() => void save(`/dependencies/${work.id}/${id}`, 'DELETE')}>연결 해제</button>}
          </li>)}
        </ul>
      </li>)}
    </ul> : <p className="tp-coord-empty">연결된 선행 작업이 없어요.</p>}
  </section>
}

export function Requests({ data, memberId, save, saving }: {
  data: Snapshot; memberId: string; save: Save; saving: boolean
}) {
  const [kind, setKind] = useState<Request['kind']>('help')
  const [workId, setWorkId] = useState('')
  const works = data.works.filter(work => work.state !== 'done' &&
    (kind === 'help' || work.assignee_ids.includes(memberId)))
  const activeWork = works.find(work => work.id === workId)
  const people = data.people.filter(person => person.id !== memberId &&
    (kind === 'help' || !activeWork?.assignee_ids.includes(person.id)))
  const name = (id: string) => data.people.find(person => person.id === id)?.name ?? '이전 팀원'

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const form = event.currentTarget
    void save('/requests', 'POST', { ...Object.fromEntries(new FormData(form)), work_id: workId, kind }).then(ok => {
      if (ok) { form.reset(); setWorkId('') }
    })
  }

  return <section className="tp-coord-section">
    <h2>도움과 인계</h2>
    <p>팀원에게 도움이 필요한 내용을 전하거나, 내가 맡은 작업의 인계를 제안할 수 있어요.</p>
    <form className="tp-coord-form" onSubmit={submit}>
      <label>요청 종류<select disabled={saving} value={kind} onChange={event => {
        setKind(event.target.value === 'transfer' ? 'transfer' : 'help')
        setWorkId('')
      }}><option value="help">도움 요청</option><option value="transfer">인계 제안</option></select></label>
      <label>작업<select disabled={saving} required value={workId} onChange={event => setWorkId(event.target.value)}>
        <option value="">작업 선택</option>{works.map(work => <option key={work.id} value={work.id}>{work.title}</option>)}
      </select></label>
      <label>받는 팀원<select disabled={saving} key={`${kind}:${workId}`} name="recipient_id" required>
        <option value="">팀원 선택</option>{people.map(person => <option key={person.id} value={person.id}>{person.name}</option>)}
      </select></label>
      {kind === 'transfer' && <>
        <label className="tp-coord-wide">진행 상황<textarea disabled={saving} name="progress" rows={2} required maxLength={2000} /></label>
        <label className="tp-coord-wide">작업 파일 위치 또는 링크<input disabled={saving} name="working_material" required maxLength={2000} /></label>
        <label>다음 응답 가능 시간<input disabled={saving} name="next_availability" required maxLength={160} /></label>
      </>}
      <label className="tp-coord-wide">{kind === 'help' ? '도움이 필요한 내용' : '남은 작업'}
        <textarea disabled={saving} name="remaining" rows={3} required maxLength={2000} /></label>
      <button disabled={saving || !activeWork || !people.length}>요청 보내기</button>
    </form>
    <h3>보내고 받은 요청</h3>
    {data.requests.length ? <ul className="tp-coord-list">{data.requests.map(item => {
      const incoming = item.recipient_id === memberId
      const decide = (action: string) => void save(`/requests/${item.id}`, 'PATCH', { action },
        action === 'accept' && item.kind === 'transfer')
      return <li key={item.id} id={`coordination-${item.id}`} tabIndex={-1}>
        <h3>{data.works.find(work => work.id === item.work_id)?.title ?? '작업'}</h3>
        <p>{requestLabel[item.kind]} · {requestStatus[item.status]} · {incoming ? `보낸 사람 ${name(item.sender_id)}` : `받는 사람 ${name(item.recipient_id)}`}</p>
        <dl>{item.kind === 'transfer' && <>
          <dt>진행 상황</dt><dd>{item.progress}</dd>
          <dt>작업 자료</dt><dd>{item.working_material}</dd>
          <dt>다음 응답 가능 시간</dt><dd>{item.next_availability}</dd>
        </>}<dt>{item.kind === 'help' ? '도움이 필요한 내용' : '남은 작업'}</dt><dd>{item.remaining}</dd></dl>
        {item.status === 'pending' && <div className="tp-coord-actions">{incoming ? <>
          <button type="button" disabled={saving} onClick={() => decide('accept')}>수락</button>
          <button type="button" disabled={saving} onClick={() => decide('decline')}>거절</button>
        </> : <button type="button" disabled={saving} onClick={() => decide('cancel')}>요청 취소</button>}</div>}
      </li>
    })}</ul> : <p className="tp-coord-empty">보내거나 받은 요청이 없어요.</p>}
  </section>
}