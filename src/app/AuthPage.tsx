import { useEffect, useRef, useState } from 'react'
import { apiErrorMessage } from '../api/client'
import { confirmPasswordReset, register, requestPasswordReset, requestSignupCode, verifySignupCode } from '../api/members'
import { WorkspaceFooter } from './WorkspaceFooter'
import { Brand, Icon } from '../shared/ui/Icon'
import { FormPanel } from '../shared/ui/FormFields'
import { useAuth } from './AuthProvider'

const workflow = [
  { title: '할 일 · 담당자 정리', detail: '누가 무엇을 맡았는지, 마감은 언제인지 한눈에 확인' },
  { title: '팀원 요청 · 파일 모으기', detail: '도움 요청, 담당 변경, 버전별 결과물까지 한곳에' },
  { title: '마감 전 완료 점검', detail: '빠진 파일이나 확인 항목이 없는지 최종 점검' },
]

const previewTasks = [
  { title: '현장 사진 정리', who: '마리오', due: '12월 15일', state: '완료', tone: 'done' },
  { title: '발표 자료 그래프 정리', who: '루이지', due: '12월 18일', state: '검토 요청', tone: 'review' },
  { title: '최종 보고서 초안', who: '정욱', due: '12월 20일', state: '진행 중', tone: 'doing' },
]

type AuthMode = 'login' | 'signup' | 'reset'
type AuthView = 'landing' | AuthMode

function WorkspacePreview() {
  return <aside className="landing-preview" aria-label="팀플링 프로젝트 화면 예시">
    <div className="landing-preview-head">
      <div>
        <p className="landing-preview-project">도시경관 조사 · 팀 프로젝트</p>
        <strong className="landing-preview-title">최종 발표 준비</strong>
      </div>
      <span className="landing-preview-due"><Icon name="cal" size={14} />12월 30일 마감</span>
    </div>
    <ul className="landing-preview-tasks">
      {previewTasks.map(task => <li key={task.title}>
        <span className={`landing-preview-check is-${task.tone}`}>{task.tone === 'done' && <Icon name="check" size={12} />}</span>
        <span className="landing-preview-task">
          <strong>{task.title}</strong>
          <small>{task.who} · {task.due}</small>
        </span>
        <span className={`landing-chip is-${task.tone}`}>{task.state}</span>
      </li>)}
    </ul>
    <div className="landing-preview-foot">
      <span className="landing-preview-file"><Icon name="clip" size={14} />발표자료_2차수정.pdf</span>
      <span className="landing-preview-check-count">완료 점검 2/3</span>
    </div>
  </aside>
}

export function AuthPage() {
  const auth = useAuth()
  const invited = location.pathname === '/project/invite/accept' || location.hash.startsWith('#invite/')
  // The logged-out home is the introduction only; sign-in and sign-up open as their own view.
  const [view, setView] = useState<AuthView>(invited ? 'login' : 'landing')
  const inAuth = view !== 'landing'
  const mode: AuthMode = view === 'landing' ? 'login' : view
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

  function clearForm() {
    setCode('')
    setCodeSent(false)
    setVerified(false)
    setFeedback('')
    setError('')
  }

  function changeMode(next: AuthMode) {
    if (busy.current) return
    clearForm()
    setView(next)
  }

  function openAuth(next: AuthMode) {
    if (busy.current) return
    clearForm()
    setView(next)
  }

  function backToLanding() {
    if (busy.current) return
    clearForm()
    setView('landing')
  }

  async function sendCode() {
    if (reset) {
      await requestPasswordReset(email.trim())
      setFeedback('가입된 이메일이면 재설정 코드를 받을 수 있어요. 코드는 5분 동안 유효해요.')
    } else {
      await requestSignupCode(email.trim())
      setFeedback('인증 코드를 보냈어요. 코드는 5분 동안 유효해요.')
    }
    setCode('')
    setCodeSent(true)
  }

  const retrySession = Boolean(auth.accessToken && !auth.member && auth.error)
  const step = !codeSent ? '2단계 중 1단계 · 이메일 입력' : reset ? '2단계 중 2단계 · 인증 코드와 새 비밀번호 입력'
    : verified ? '3단계 중 3단계 · 계정 정보 입력' : '3단계 중 2단계 · 이메일 인증'
  const pendingLabel = mode === 'login' ? '로그인 중' : !codeSent ? '인증 코드 보내는 중' : reset ? '비밀번호 바꾸는 중'
    : !verified ? '코드 확인 중' : '가입 중'
  useEffect(() => {
    document.title = inAuth ? `${signup ? '회원가입' : reset ? '비밀번호 재설정' : '로그인'} · 팀플링` : '팀플링 · 팀 프로젝트 작업 공간'
  }, [inAuth, signup, reset])
  const homeHref = (location.pathname || '/') + (location.search ?? '')
  return <div className={`auth-studio landing${inAuth ? ' is-auth' : ''}`}>
    <div className="landing-shell">
      <header className="landing-header">
        <a className="landing-brand" href={homeHref} onClick={event => {
          event.preventDefault()
          if (inAuth) backToLanding()
          else window.scrollTo({ top: 0, behavior: 'smooth' })
        }}><Brand /></a>
        {inAuth
          ? <button type="button" className="landing-back" onClick={backToLanding}><Icon name="back" size={15} />메인으로</button>
          : <nav className="landing-actions" aria-label="계정">
            <button type="button" className="landing-login" onClick={() => openAuth('login')}>로그인</button>
            <button type="button" className="landing-signup" onClick={() => openAuth('signup')}>회원가입</button>
          </nav>}
      </header>
      {inAuth
        ? <main className="landing-auth-main">
          <section className="landing-auth" aria-label="로그인 및 회원가입">
            {invited && <p className="landing-notice">초대받은 이메일로 로그인하면 초대 수락 화면으로 돌아가요.</p>}
            {auth.loading ? <p role="status" className="landing-auth-status">로그인 상태를 확인하는 중이에요.</p> : <FormPanel title={signup ? '회원가입' : reset ? '비밀번호 재설정' : '로그인'}>
              {mode !== 'login' && <p className="auth-step">{step}
                {codeSent && <button type="button" disabled={pending} onClick={() => {
                  setVerified(false); setCodeSent(false); setFeedback(''); setCode('')
                  document.querySelector<HTMLInputElement>('input[name=email]')?.focus()
                }}>이메일 변경</button>}</p>}
              {retrySession ? <>
                <p className="status-feedback is-error" role="alert">{auth.error}</p>
                <button type="button" onClick={() => void auth.refresh().catch(() => {})}>로그인 상태 다시 확인</button>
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
                      setError('새 비밀번호와 확인 값이 서로 달라요. 다시 입력해 주세요.')
                      formElement.querySelector<HTMLInputElement>('[name="passwordConfirm"]')?.focus()
                      return
                    }
                    await confirmPasswordReset(email.trim(), code.trim(), password)
                    setView('login')
                    clearForm()
                    setFeedback('비밀번호를 바꿨어요. 새 비밀번호로 로그인해 주세요.')
                    return
                  } else if (!verified) {
                    await verifySignupCode(email.trim(), code.trim())
                    setVerified(true)
                    setFeedback('이메일을 확인했어요. 10분 안에 계정 정보를 입력해 가입을 마쳐 주세요.')
                  } else {
                    form.set('email', email.trim())
                    await register(form)
                    setView('login')
                    clearForm()
                    setFeedback('가입이 끝났어요. 로그인해 주세요.')
                  }
                })
              }}>
                <fieldset disabled={pending} className="edit-form">
                  <label>이메일 (필수)<input name="email" type="email" autoComplete="email" required aria-describedby="auth-email-hint" value={email} onChange={event => {
                    setEmail(event.target.value)
                    setCode('')
                    setCodeSent(false)
                    setVerified(false)
                    setFeedback('')
                  }} /><small className="field-hint" id="auth-email-hint">{mode === 'login' ? '가입할 때 쓴 이메일을 입력해 주세요.' : '인증 코드를 받을 이메일이에요.'}</small></label>
                  {(signup || reset) && codeSent && !verified && <>
                    <label>인증 코드 (필수)<input name="code" required inputMode="numeric" autoComplete="one-time-code" pattern="[0-9]{6}" maxLength={6}
                      aria-describedby="auth-code-hint" value={code} onChange={event => setCode(event.target.value.replace(/\D/g, ''))} />
                      <small className="field-hint" id="auth-code-hint">이메일로 받은 숫자 6자리를 입력해 주세요. 코드는 5분 동안 유효하고, 재전송하면 가장 최근 코드만 쓸 수 있어요.</small></label>
                    <button type="button" onClick={() => void run(sendCode)}>인증 코드 재전송</button>
                  </>}
                  {(mode === 'login' || verified || (reset && codeSent)) && <label>{reset ? '새 비밀번호' : '비밀번호'} (필수)<input
                    key={mode} type="password" name="password" required minLength={mode === 'login' ? undefined : 8}
                    aria-describedby={mode === 'login' ? undefined : 'auth-password-hint'}
                    autoComplete={mode === 'login' ? 'current-password' : 'new-password'} />
                    {mode !== 'login' && <small className="field-hint" id="auth-password-hint">8자 이상으로 정해 주세요.</small>}</label>}
                  {reset && codeSent && <label>새 비밀번호 확인 (필수)<input type="password" name="passwordConfirm" required minLength={8} autoComplete="new-password"
                    aria-describedby="auth-password-confirm-hint" /><small className="field-hint" id="auth-password-confirm-hint">위 비밀번호와 똑같이 입력해 주세요.</small></label>}
                  {signup && verified && <label>이름 (선택)<input name="username" autoComplete="name" aria-describedby="auth-name-hint" />
                    <small className="field-hint" id="auth-name-hint">팀원에게 보일 이름이에요. 비워 두면 이메일이 대신 보여요.</small></label>}
                  {(error || auth.error) && <p className="status-feedback is-error" role="alert">{error || auth.error}</p>}
                  {feedback && <p className="status-feedback" role="status">{feedback}</p>}
                  <div className="actions form-footer">
                    <button className="primary">{pending ? pendingLabel : mode === 'login' ? '로그인' : !codeSent ? '인증 코드 보내기' : reset ? '비밀번호 변경' : !verified ? '코드 확인' : '가입하기'}</button>
                    {mode === 'login' ? <>
                      <button type="button" onClick={() => changeMode('signup')}>회원가입</button>
                      <button type="button" onClick={() => changeMode('reset')}>비밀번호를 잊으셨나요?</button>
                    </> : <button type="button" onClick={() => changeMode('login')}>로그인으로 돌아가기</button>}
                  </div>
                </fieldset>
              </form>}
            </FormPanel>}
          </section>
        </main>
        : <main className="landing-main">
          <section className="landing-intro" aria-labelledby="landing-title">
            <p className="landing-eyebrow">팀 프로젝트 작업 공간</p>
            <h1 id="landing-title">흩어진 팀 일정과 파일,<br className="landing-break" /> 한곳에서 끝까지</h1>
            <p className="landing-lead">할 일 배분부터 팀원 요청, 마감 전 완료 점검까지 팀 프로젝트 흐름을 가볍게 정리해요.</p>
            <ol className="landing-steps">
              {workflow.map((item, index) => <li key={item.title}>
                <span className="landing-step-no" aria-hidden="true">{String(index + 1).padStart(2, '0')}</span>
                <span className="landing-step-text"><strong>{item.title}</strong><small>{item.detail}</small></span>
              </li>)}
            </ol>
          </section>
          <WorkspacePreview />
        </main>}
      <WorkspaceFooter onTop={() => window.scrollTo({ top: 0, behavior: 'smooth' })} />
    </div>
  </div>
}
