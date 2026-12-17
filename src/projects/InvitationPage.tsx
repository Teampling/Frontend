import { useEffect, useState } from 'react'
import { ApiError, apiErrorMessage } from '../api/client'
import { answerInvitation } from '../api/projects'
import { previewInvitation } from '../api/team'
import { replaceWorkspaceRoute } from '../app/useHashRoute'
import type { InvitationPreview } from '../api/team'
import { useApiAction } from '../api/useApiAction'
import { useAuth } from '../app/AuthProvider'
import { formatDateTimeLabel } from '../shared/dates'
import { Empty } from '../shared/ui/Content'

type InvitationProps = { token: string; reload: () => Promise<void> }
const expired = '초대가 만료됐어요. 팀장에게 다시 초대를 요청해 주세요.'
const invalid = '유효한 초대가 아니거나 다른 계정으로 보낸 초대예요.'

export function InvitationPage(props: InvitationProps) {
  const { member, logout } = useAuth()
  const token = location.hash.startsWith('#invite/') ? location.hash.slice('#invite/'.length) : props.token
  if (!member || !token) return <Empty action={<a href="/#projects">프로젝트 목록 보기</a>}>초대 링크를 확인해 주세요.</Empty>
  return <Recipient key={member.id + ':' + token} {...props} token={token} email={member.email} logout={logout} />
}

function Recipient({ token, email, reload, logout }: InvitationProps & { email: string; logout: () => void }) {
  const [preview, setPreview] = useState<InvitationPreview>()
  const [error, setError] = useState('')
  const [attempt, setAttempt] = useState(0)
  const action = useApiAction()

  useEffect(() => {
    const controller = new AbortController()
    const { signal } = controller
    let timer: number | undefined
    previewInvitation(token, signal).then(data => {
      if (signal.aborted) return
      if (!data.is_member) {
        const remaining = Date.parse(data.expires_at) - Date.now()
        if (!(remaining > 0)) return setError(expired)
        timer = window.setTimeout(() => { setPreview(undefined); setError(expired) }, remaining)
      }
      setPreview(data)
    }).catch(failure => {
      if (!signal.aborted) setError(failure instanceof ApiError && failure.status === 410 ? expired :
        failure instanceof ApiError && [403, 404].includes(failure.status) ? invalid : apiErrorMessage(failure))
    })
    return () => { controller.abort(); window.clearTimeout(timer) }
  }, [token, attempt])

  if (!preview) return <section className="team-invitation">
    <p role={error ? 'alert' : 'status'}>{error || '초대 확인 중…'}</p>
    {error && <><p>지금 로그인한 계정은 {email}이에요. 초대를 받은 이메일과 다르면 다른 계정으로 로그인해 주세요.</p><div className="actions">
      <button type="button" className="primary" onClick={logout}>다른 계정으로 로그인</button>
      <button onClick={() => { setError(''); setAttempt(value => value + 1) }}>초대 다시 확인</button>
      <a href="/#projects">프로젝트 목록</a>
    </div></>}
  </section>

  const target = '/#project/' + preview.project_id + '/overview'
  function respond(answer: 'accept' | 'decline') {
    if (answer === 'decline' && !window.confirm('초대를 거절할까요? 이 링크로는 다시 수락할 수 없어서, 마음이 바뀌면 팀장에게 새 초대를 요청해야 해요.')) return
    const original = location.href
    void action.run(async () => {
      try { await answerInvitation(token, answer) }
      catch (failure) {
        if (failure instanceof ApiError && [403, 404, 410].includes(failure.status)) {
          setPreview(undefined)
          setError(failure.status === 410 ? expired : invalid)
          return
        }
        throw failure
      }
      if (location.href === original) {
        replaceWorkspaceRoute(answer === 'accept' ? target : '/#projects')
      }
      await reload()
    })
  }
  return <section className="team-invitation">
    <h2>{preview.project_name}</h2>
    <dl>
      <dt>초대한 사람</dt><dd>{preview.inviter_name || '이름 정보 없음'}</dd>
      <dt>접속 계정</dt><dd>{email}</dd>
      <dt>초대 상태</dt><dd>{preview.is_member ? '이미 참여 중' : formatDateTimeLabel(preview.expires_at) + '까지 수락할 수 있어요'}</dd>
    </dl>
    {preview.is_member ? <a className="team-cta" href={target}>프로젝트 열기</a> : <div className="actions">
      <button className="primary" disabled={action.pending} onClick={() => respond('accept')}>초대 수락</button>
      <button disabled={action.pending} onClick={() => respond('decline')}>초대 거절</button>
      <button type="button" disabled={action.pending} onClick={logout}>다른 계정으로 로그인</button>
      <a href="/#projects">나중에</a>
    </div>}
    {action.error && <p className="status-feedback is-error" role="alert">{action.error}</p>}
  </section>
}