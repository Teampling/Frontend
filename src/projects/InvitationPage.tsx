import { answerInvitation } from '../api/projects'
import { useApiAction } from '../api/useApiAction'
import { Empty, Heading } from '../shared/ui/Content'

export function InvitationPage({ token, reload }: { token: string; reload: () => Promise<void> }) {
  const action = useApiAction()

  if (!token) return <Empty>초대 링크가 올바르지 않습니다. <a href="/#projects">프로젝트 목록</a></Empty>

  return <section className="form-panel invite-preview">
    <Heading title="프로젝트 초대" />
    <p>받은 초대에 응답하세요.</p>
    <div className="actions">
      {(['accept', 'decline'] as const).map(answer => <button type="button" key={answer} disabled={action.pending} onClick={() => {
        void action.run(async () => {
          await answerInvitation(token, answer)
          history.replaceState(null, '', '/#projects')
          window.dispatchEvent(new HashChangeEvent('hashchange'))
          await reload()
        })
      }}>{answer === 'accept' ? '초대 수락' : '초대 거절'}</button>)}
      <a href="/#projects">프로젝트 목록</a>
    </div>
    <p className="status-feedback is-error" role="status">{action.error}</p>
  </section>
}
