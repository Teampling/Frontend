import { useEffect, useState } from 'react'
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
import { readFields } from '../shared/ui/FormFields'

const labels = { pending: '대기 중', expired: '만료', declined: '거절', accepted: '수락', cancelled: '취소' }
const timestamp = (value: string) => new Date(value).toLocaleString('ko-KR', { dateStyle: 'medium', timeStyle: 'short' })

export function TeamInvites({ project, open }: { project: Project; open: boolean }) {
  const [rows, setRows] = useState<TeamInvitation[]>()
  const [failure, setFailure] = useState('')
  const [revision, setRevision] = useState(0)
  const [invitee, setInvitee] = useState<Account>()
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
  function update(request: () => Promise<unknown>, message: string) {
    setFeedback('')
    void action.run(async () => {
      try {
        await request()
        setInvitee(undefined)
        setFeedback(message)
      } finally { refresh() }
    })
  }
  function status(row: TeamInvitation) {
    return row.status === 'pending' && Date.parse(row.expires_at) <= now ? 'expired' : row.status
  }
  const active = (rows ?? []).filter(row => status(row) === 'pending')
  const history = (rows ?? []).filter(row => status(row) !== 'pending')
  const duplicate = active.some(row => row.member_id === invitee?.id || row.email.toLowerCase() === invitee?.email.toLowerCase())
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
    {open && <form className="team-search" onSubmit={event => {
      const email = readFields(event)('email')
      setInvitee(undefined)
      setFeedback('')
      void action.run(async () => setInvitee(await findMemberByEmail(email)))
    }}>
      <div className="team-tools"><input autoFocus type="email" name="email" aria-label="회원 이메일" required
        placeholder="팀플링 가입 이메일" disabled={action.pending} onChange={() => { setInvitee(undefined); setFeedback('') }} />
        <button className="primary" disabled={action.pending}>회원 찾기</button>
        <a href={projectUrl(project, 'members')}>닫기</a></div>
      {invitee && <div className="team-line"><span>{invitee.username} · {invitee.email}</span>
        {joined(invitee.id) ? <span>이미 참여 중이에요.</span> : duplicate ? <span>이미 초대했어요. 아래에서 재전송할 수 있어요.</span> :
          <button type="button" className="primary" disabled={action.pending || !rows}
            onClick={() => update(() => inviteMember(project.id, invitee.id), '초대를 보냈어요.')}>초대 보내기</button>}
      </div>}
    </form>}
    {feedback && <p role="status">{feedback}</p>}
    {action.error && <p className="status-feedback is-error" role="alert">{action.error}</p>}
    <div className="team-line"><h3>초대 대기 {rows && active.length}</h3>
      <button type="button" disabled={action.pending || (!rows && !failure)} onClick={refresh}>새로고침</button>
    </div>
    {failure ? <p role="alert">{failure}</p> : !rows ? <p role="status">초대 목록 확인 중…</p> : <>
      {(open || active.length > 0 || history.length > 0) && <p>링크는 7일간 유효해요. 발송 1분 후부터 재전송할 수 있어요.</p>}
      {active.length > 0 && <ul>{active.map(record)}</ul>}
      {history.length > 0 && <details><summary>지난 초대 {history.length}</summary><ul>{history.map(record)}</ul></details>}
    </>}
  </section>
}
