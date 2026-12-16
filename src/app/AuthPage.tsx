import { useRef, useState } from 'react'
import { apiErrorMessage } from '../api/client'
import { confirmPasswordReset, register, requestPasswordReset, requestSignupCode, verifySignupCode } from '../api/members'
import { PublicGuide } from './PublicGuide'
import { Brand } from '../shared/ui/Icon'
import { FormPanel } from '../shared/ui/FormFields'
import { useAuth } from './AuthProvider'

export function AuthPage() {
  const auth = useAuth()
  const [mode, setMode] = useState<'login' | 'signup' | 'reset'>('login')
  const signup = mode === 'signup'
  const reset = mode === 'reset'
  const [email, setEmail] = useState('')
  const [code, setCode] = useState('')
  const [codeSent, setCodeSent] = useState(false)
  const [verified, setVerified] = useState(false)
  const busy = useRef(false)
  const [pending, setPending] = useState(false)
  const [feedback, setFeedback] = useState('')
  const [error, setError] = useState('')

  async function run(action: () => Promise<void>) {
    if (busy.current) return
    busy.current = true
    setPending(true)
    setError('')
    try { await action() } catch (failure) { setError(apiErrorMessage(failure)) }
    finally { busy.current = false; setPending(false) }
  }

  function changeMode(next: typeof mode) {
    if (busy.current) return
    setMode(next)
    setCode('')
    setCodeSent(false)
    setVerified(false)
    setFeedback('')
    setError('')
  }

  async function sendCode() {
    if (reset) {
      await requestPasswordReset(email.trim())
      setFeedback('가입된 이메일이면 재설정 코드를 받을 수 있습니다.')
    } else {
      await requestSignupCode(email.trim())
      setFeedback('인증 코드를 보냈습니다.')
    }
    setCode('')
    setCodeSent(true)
  }

  const retrySession = Boolean(auth.accessToken && !auth.member && auth.error)
  const invited = location.pathname === '/project/invite/accept' || location.hash.startsWith('#invite/')
  return <div className="auth-studio">
    <main>
      <Brand />
      <p className="auth-promise">팀 과제의 할 일과 파일을 한곳에서 확인하세요.</p>
      {invited && <p>초대받은 이메일로 로그인하면 초대 수락 화면으로 돌아가요.</p>}
      {auth.loading ? <p role="status">로그인 상태를 확인하는 중입니다.</p> : <FormPanel title={signup ? '회원가입' : reset ? '비밀번호 재설정' : '로그인'}>
        {mode !== 'login' && <p className="auth-step">{!codeSent ? '1 · 이메일 입력' : verified ? '3 · 계정 정보 입력' : '2 · 이메일 인증'}
          {codeSent && <button type="button" disabled={pending} onClick={() => {
            setVerified(false); setCodeSent(false); setFeedback(''); setCode('')
            document.querySelector<HTMLInputElement>('input[name=email]')?.focus()
          }}>이메일 변경</button>}</p>}
        {retrySession ? <>
          <p className="status-feedback is-error" role="status">{auth.error}</p>
          <button type="button" onClick={() => void auth.refresh().catch(() => {})}>다시 시도</button>
          <button type="button" onClick={auth.logout}>다시 로그인</button>
        </> : <form className="edit-form" onSubmit={event => {
          event.preventDefault()
          const formElement = event.currentTarget
          const form = new FormData(formElement)
          void run(async () => {
            if (mode === 'login') return auth.login(email.trim(), String(form.get('password') ?? ''))
            if (!codeSent) return sendCode()
            if (reset) {
              const password = String(form.get('password') ?? '')
              if (password !== String(form.get('passwordConfirm') ?? '')) {
                setError('새 비밀번호와 확인 값이 일치하지 않습니다.')
                formElement.querySelector<HTMLInputElement>('[name="passwordConfirm"]')?.focus()
                return
              }
              await confirmPasswordReset(email.trim(), code.trim(), password)
              setMode('login')
              setCodeSent(false)
              setCode('')
              setFeedback('비밀번호를 변경했습니다. 새 비밀번호로 로그인해 주세요.')
              return
            } else if (!verified) {
              await verifySignupCode(email.trim(), code.trim())
              setVerified(true)
              setFeedback('이메일이 확인되었습니다. 계정 정보를 입력하세요.')
            } else {
              form.set('email', email.trim())
              await register(form)
              setMode('login')
              setFeedback('가입이 완료됐습니다. 로그인해 주세요.')
            }
          })
        }}>
          <fieldset disabled={pending} className="edit-form">
            <label>이메일<input name="email" type="email" autoComplete="email" required value={email} onChange={event => {
              setEmail(event.target.value)
              setCode('')
              setCodeSent(false)
              setVerified(false)
              setFeedback('')
            }} /></label>
            {(signup || reset) && codeSent && !verified && <>
              <label>인증 코드<input name="code" required inputMode="numeric" autoComplete="one-time-code" pattern="[0-9]{6}" value={code} onChange={event => setCode(event.target.value)} /></label>
              <button type="button" onClick={() => void run(sendCode)}>코드 재전송</button>
            </>}
            {(mode === 'login' || verified || (reset && codeSent)) && <label>{reset ? '새 비밀번호' : '비밀번호'}<input
              key={mode} type="password" name="password" required minLength={mode === 'login' ? undefined : 8}
              autoComplete={mode === 'login' ? 'current-password' : 'new-password'} /></label>}
            {reset && codeSent && <label>새 비밀번호 확인<input type="password" name="passwordConfirm" required minLength={8} autoComplete="new-password" /></label>}
            {signup && verified && <label>이름<input name="username" autoComplete="name" /></label>}
            <p className="status-feedback is-error" role="status">{error || auth.error}</p>
            <p className="status-feedback" role="status">{feedback}</p>
            <div className="actions form-footer">
              <button className="primary">{pending ? '처리 중' : mode === 'login' ? '로그인' : !codeSent ? '인증 코드 보내기' : reset ? '비밀번호 변경' : !verified ? '코드 확인' : '가입하기'}</button>
              {mode === 'login' ? <>
                <button type="button" onClick={() => changeMode('signup')}>회원가입</button>
                <button type="button" onClick={() => changeMode('reset')}>비밀번호를 잊으셨나요?</button>
              </> : <button type="button" onClick={() => changeMode('login')}>로그인으로 돌아가기</button>}
            </div>
          </fieldset>
        </form>}
      </FormPanel>}
      <PublicGuide />
    </main>
  </div>
}
