import { useRef, useState } from 'react'
import { withdrawAccount } from '../api/account'
import { apiErrorMessage } from '../api/client'
import { useAuth } from '../app/AuthProvider'

const phrase = '회원 탈퇴'

export function Withdrawal({ disabled, onWithdrawn }: { disabled: boolean; onWithdrawn?: () => void }) {
  const { member, logout } = useAuth()
  const dialog = useRef<HTMLDialogElement>(null)
  const trigger = useRef<HTMLButtonElement>(null)
  const busy = useRef(false)
  const [pending, setPending] = useState(false)
  const [consent, setConsent] = useState(false)
  const [confirmation, setConfirmation] = useState('')
  const [error, setError] = useState('')
  const valid = consent && confirmation === phrase && !disabled

  async function withdraw() {
    if (!member || busy.current || !valid || !dialog.current?.open) return
    busy.current = true
    setPending(true)
    setError('')
    try {
      await withdrawAccount(member.id, () => {
        // endSession clears local access and notifies peers before waiting for the server.
        void logout()
        onWithdrawn?.()
        history.replaceState({ ...history.state, teamplingRoute: undefined }, '', location.pathname + location.search)
      })
    } catch (failure) {
      busy.current = false
      setPending(false)
      setError('탈퇴를 확인하지 못했어요. ' + apiErrorMessage(failure))
    }
  }

  return <section className="account-withdrawal" aria-labelledby="withdrawal-title">
    <h2 id="withdrawal-title">계정 탈퇴</h2>
    <p className="muted">탈퇴하면 계정이 비활성화되고 로그아웃돼요. 팀에 공유한 자료와 대화는 남을 수 있어요.</p>
    <button type="button" ref={trigger} aria-haspopup="dialog" disabled={disabled || pending} onClick={() => {
      setConsent(false)
      setConfirmation('')
      setError('')
      dialog.current?.showModal()
    }}>{phrase}</button>
    <dialog ref={dialog} aria-labelledby="withdrawal-question" aria-describedby="withdrawal-effect"
      onCancel={event => { if (busy.current) event.preventDefault() }} onClose={() => trigger.current?.focus()}>
      <h2 id="withdrawal-question">정말 탈퇴할까요?</h2>
      <p id="withdrawal-effect"><strong>{member?.email}</strong> 계정이 비활성화되고 다시 로그인할 수 없어요. 이 화면에서 되돌릴 수 없어요. 개인정보가 즉시 모두 삭제되지는 않으며, 협업 기록과 백업이 남을 수 있어요.</p>
      <label><input type="checkbox" disabled={pending} checked={consent} onChange={event => setConsent(event.target.checked)} />탈퇴 후 계정을 사용할 수 없음을 확인했어요.</label>
      <label>확인을 위해 ‘{phrase}’를 입력해 주세요.
        <input type="text" autoComplete="off" disabled={pending} value={confirmation} onChange={event => setConfirmation(event.target.value)} />
      </label>
      {error && <p role="alert" className="status-feedback is-error">{error}</p>}
      {pending && <p role="status">탈퇴 처리 중이에요.</p>}
      <div className="actions">
        <button type="button" disabled={pending} onClick={() => dialog.current?.close()}>취소</button>
        <button className="confirm-withdrawal" type="button" disabled={!valid || pending} onClick={() => void withdraw()}>탈퇴 확정</button>
      </div>
    </dialog>
  </section>
}
