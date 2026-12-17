import { useEffect, useId, useState } from 'react'
import { apiErrorMessage } from '../api/client'
import { findMemberByEmail } from '../api/members'
import type { Account } from '../api/members'
import { inviteMember } from '../api/projects'
import { cancelInvitation, listInvitations, resendInvitation } from '../api/team'
import type { TeamInvitation } from '../api/team'
import { useApiAction } from '../api/useApiAction'
import type { Project } from '../data'
import { projectUrl } from '../shared/navigation'
import { projectMembers } from '../shared/project'
import { formatDateTimeLabel } from '../shared/dates'
import { readFields } from '../shared/ui/FormFields'

const labels = { pending: '대기 중', expired: '만료', declined: '거절', accepted: '수락', cancelled: '취소' }
const timestamp = formatDateTimeLabel

function InviteForm({ project, active, ready, pending, resetFeedback, send }: {
  project: Project; active: TeamInvitation[]; ready: boolean; pending: boolean; resetFeedback: () => void
  send: (id: string, onSent: () => void) => void
}) {
  // The confirmed account, lookup, and email field belong to this opening of the form.
  const [invitee, setInvitee] = useState<Account>()
  const lookup = useApiAction()
  const busy = pending || lookup.pending
  const emailId = useId()
  const duplicate = active.some(row => row.member_id === invitee?.id || row.email.toLowerCase() === invitee?.email.toLowerCase())
  const joined = invitee && projectMembers(project).some(person => person.id === invitee.id)
  return <><h3>가입한 이메일로 초대</h3><p>상대가 팀플링에 가입할 때 쓴 이메일을 입력해 주세요. 받는 사람을 확인한 다음 초대를 보낼 수 있어요.</p>
    <form className="team-search" onSubmit={event => {
      const email = readFields(event)('email')
      if (busy) return
      setInvitee(undefined)
      resetFeedback()
      void lookup.run(async () => setInvitee(await findMemberByEmail(email)))
    }}>
      <div className="team-tools"><label htmlFor={emailId}>가입한 이메일 (필수)</label>
        <input id={emailId} autoFocus type="email" name="email" required
        placeholder="예: teammate@example.com" disabled={busy} onChange={() => { setInvitee(undefined); resetFeedback() }} />
        <button className="primary" disabled={busy}>받는 사람 확인</button>
        <a href={projectUrl(project, 'members')}>닫기</a></div>
      {invitee && <div className="team-line"><span>{invitee.username} · {invitee.email}</span>
        {joined ? <span>이미 참여 중이에요.</span> : duplicate ? <span>이미 초대했어요. 아래에서 재전송할 수 있어요.</span> :
          <><button type="button" className="primary" disabled={busy || !ready} aria-describedby={!ready ? 'invite-ready-hint' : undefined}
            onClick={() => send(invitee.id, () => setInvitee(undefined))}>초대 보내기</button>
            {!ready && <small className="field-hint" id="invite-ready-hint">초대 목록을 확인한 뒤에 보낼 수 있어요.</small>}</>}
      </div>}
    </form>
    {lookup.error && <p className="status-feedback is-error" role="alert">{lookup.error}</p>}
    <details><summary>아직 가입하지 않았다면</summary>
      <p>팀플링에서 먼저 가입해 달라고 알려 주세요. 가입에 사용한 이메일을 받으면 여기에서 초대할 수 있어요.</p>
    </details>
  </>
}

export function TeamInvites({ project, open }: { project: Project; open: boolean }) {
  const [rows, setRows] = useState<TeamInvitation[]>()
  const [failure, setFailure] = useState('')
  const [revision, setRevision] = useState(0)
  const [feedback, setFeedback] = useState('')
  const [now, setNow] = useState(Date.now)
  const action = useApiAction()
  useEffect(() => {
    const controller = new AbortController()
    listInvitations(project.id, controller.signal).then(result => {
      if (!controller.signal.aborted) { setRows(result); setNow(Date.now()) }
    }).catch(error => { if (!controller.signal.aborted) setFailure(apiErrorMessage(error)) })
    return () => controller.abort()
  }, [project.id, revision])
  useEffect(() => {
    if (!rows?.some(row => row.status === 'pending' || Date.parse(row.resend_at) > Date.now())) return
    const timer = window.setInterval(() => setNow(Date.now()), 1000)
    return () => window.clearInterval(timer)
  }, [rows])
  function refresh() {
    setRows(undefined)
    setFailure('')
    setRevision(value => value + 1)
  }
  function update(request: () => Promise<unknown>, message: string, onSuccess?: () => void) {
    setFeedback('')
    void action.run(async () => {
      try {
        await request()
        onSuccess?.()
        setFeedback(message)
      } finally { refresh() }
    })
  }
  function status(row: TeamInvitation) {
    return row.status === 'pending' && Date.parse(row.expires_at) <= now ? 'expired' : row.status
  }
  const active = (rows ?? []).filter(row => status(row) === 'pending')
  const history = (rows ?? []).filter(row => status(row) !== 'pending')
  const joined = (id: string) => projectMembers(project).some(person => person.id === id)
  function record(row: TeamInvitation) {
    const state = status(row)
    const wait = Math.max(0, Math.ceil((Date.parse(row.resend_at) - now) / 1000))
    const canResend = state === 'pending' || (state === 'expired' && !joined(row.member_id) &&
      rows?.find(item => item.member_id === row.member_id)?.id === row.id)
    return <li className="team-line" key={row.id}>
      <div className="team-identity"><strong>{row.username || row.email}</strong>{row.username && <small>{row.email}</small>}</div>
      <div className="team-identity"><span>{labels[state]}</span>
        <small>{state === 'pending' || state === 'expired' ? timestamp(row.expires_at) + ' 만료' : timestamp(row.sent_at) + ' 발송'}</small>
      </div>
      <div className="team-tools">
        {canResend && <button type="button" disabled={action.pending || wait > 0}
          onClick={() => update(() => resendInvitation(project.id, row.id), '새 초대를 보냈어요. 이전 링크는 사용할 수 없어요.')}>
          {wait ? `${wait}초 후 재전송` : '재전송'}</button>}
        {state === 'pending' && <button type="button" disabled={action.pending} onClick={() => {
          if (window.confirm(row.email + ' 초대를 취소할까요? 기존 링크는 사용할 수 없어요.')) {
            update(() => cancelInvitation(project.id, row.id), '초대를 취소했어요.')
          }
        }}>초대 취소</button>}
      </div>
    </li>
  }
  return <section className="team-invites" aria-label="초대 관리">
    {open && <InviteForm project={project} active={active} ready={!!rows} pending={action.pending}
      resetFeedback={() => setFeedback('')}
      send={(id, onSent) => update(() => inviteMember(project.id, id), '초대를 보냈어요.', onSent)} />}
    {feedback && <p role="status">{feedback}</p>}
    {action.error && <p className="status-feedback is-error" role="alert">{action.error}</p>}
    <div className="team-line"><h3>초대 대기 {rows && active.length}</h3>
      <button type="button" disabled={action.pending || (!rows && !failure)} aria-label={!rows && !failure ? '초대 목록을 불러오는 중이라 새로고침할 수 없어요' : undefined} onClick={refresh}>초대 목록 새로고침</button>
    </div>
    {failure ? <p role="alert">{failure} <button type="button" onClick={refresh}>초대 목록 다시 불러오기</button></p> : !rows ? <p role="status">초대 목록 확인 중…</p> : <>
      {active.length > 0 ? <p>보낸 링크는 7일간 유효해요. 발송 1분 후부터 재전송할 수 있어요.</p>
        : <p>대기 중인 초대가 없어요.{!open && <> <a href={projectUrl(project, 'members/invite')}>팀원 초대하기</a></>}</p>}
      {active.length > 0 && <ul>{active.map(record)}</ul>}
      {history.length > 0 && <details><summary>지난 초대 {history.length}</summary><ul>{history.map(record)}</ul></details>}
    </>}
  </section>
}
