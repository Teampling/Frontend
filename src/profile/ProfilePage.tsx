import { useLayoutEffect, useRef, useState } from 'react'
import { updateMe } from '../api/members'
import { useApiAction } from '../api/useApiAction'
import { useAuth } from '../app/AuthProvider'
import { registerProfileNavigationGuard } from '../app/useHashRoute'
import { Avatar } from '../shared/ui/Avatar'
import { Icon } from '../shared/ui/Icon'
import { ProfilePortfolio } from './ProfilePortfolio'
import { AccountSettings } from './AccountSettings'
import type { PortfolioProps } from './ProfilePortfolio'
import './portfolio.css'
import './account.css'

type Props = PortfolioProps & { returnTo?: string; portfolio?: boolean; settings?: boolean; onWithdrawn?: () => void }

export function ProfilePage({ returnTo, portfolio, settings, onWithdrawn, ...props }: Props) {
  const [dirty, setDirty] = useState(false)
  const dirtyRef = useRef(false)
  useLayoutEffect(() => registerProfileNavigationGuard(() => dirtyRef.current), [])
  useLayoutEffect(() => {
    if (!dirty) return
    function block(event: BeforeUnloadEvent) {
      if (!dirtyRef.current) return
      event.preventDefault()
      event.returnValue = true
    }
    window.addEventListener('beforeunload', block)
    return () => window.removeEventListener('beforeunload', block)
  }, [dirty])
  const { member, refresh, logout } = useAuth()
  const action = useApiAction()
  const photoInput = useRef<HTMLInputElement>(null)
  const photoButton = useRef<HTMLButtonElement>(null)
  const savedFields = useRef<FormData>(null)
  const [file, setFile] = useState<File>()
  const [preview, setPreview] = useState('')
  useLayoutEffect(() => {
    if (!file) { setPreview(''); return }
    const url = URL.createObjectURL(file)
    setPreview(url)
    return () => URL.revokeObjectURL(url)
  }, [file])
  const filename = file?.name
  const [photoError, setPhotoError] = useState('')
  const [saved, setSaved] = useState(false)
  // The hash guard has already confirmed discarding the form before switching views.
  useLayoutEffect(() => {
    if (!portfolio) return
    dirtyRef.current = false
    savedFields.current = null
    setDirty(false)
    setFile(undefined)
    setPhotoError('')
    setSaved(false)
    action.clearError()
  }, [portfolio])
  if (!member) return null
  if (portfolio) return <ProfilePortfolio {...props} memberId={member.id} />
  const account = member
  const name = member.username || member.email
  function markDirty(value: boolean) {
    dirtyRef.current = value
    setDirty(value)
  }
  function fieldsChanged(data: FormData) {
    return (['username', 'organization', 'detail'] as const).some(key => {
      const value = account[key] ?? ''
      const initialValue = key === 'detail' ? value.replace(/\r\n?/g, '\n') : value.replace(/[\r\n]/g, '')
      return data.get(key) !== (savedFields.current?.get(key) ?? initialValue)
    })
  }

  function undo(form: HTMLFormElement) {
    for (const key of ['username', 'organization', 'detail'] as const) {
      const field = form.elements.namedItem(key)
      if (field instanceof HTMLInputElement || field instanceof HTMLTextAreaElement) {
        field.value = String(savedFields.current?.get(key) ?? account[key] ?? '')
      }
    }
    if (photoInput.current) photoInput.current.value = ''
    setFile(undefined)
    setPhotoError('')
    setSaved(false)
    action.clearError()
    markDirty(false)
    form.querySelector<HTMLInputElement>('input[name=username]')?.focus()
  }

  const tabs = <nav className="account-tabs" aria-label="내 정보">
    <a href="#account" aria-current={!settings ? 'page' : undefined}>프로필</a>
    <a href="#account/settings" aria-current={settings ? 'page' : undefined}>설정</a>
  </nav>
  if (settings) return <>{tabs}<AccountSettings onDirty={markDirty} onWithdrawn={onWithdrawn} /></>
  return <div className="profile-layout">
    {tabs}
    <aside className="profile-links" aria-label="내 활동">
      <a className="profile-portfolio-link" href="#account/portfolio">
        <strong>포트폴리오 만들기</strong><Icon name="arrow" />
        <span>프로젝트별로 내가 한 일을 골라 PDF로 저장해요.</span>
      </a>
    </aside>
    <section className="profile-editor" aria-labelledby="profile-title">
      <h2 id="profile-title">프로필 편집</h2>
    <form className="edit-form" onChange={event => {
      const data = new FormData(event.currentTarget)
      setSaved(false)
      markDirty(!!photoInput.current?.files?.length || fieldsChanged(data))
    }} onSubmit={event => {
      event.preventDefault()
      if (!dirty || action.pending) return
      const form = new FormData(event.currentTarget)
      const file = photoInput.current?.files?.[0]
      if (!file) form.delete('profile_file')
      setSaved(false)
      void action.run(async () => {
        await updateMe(member.id, form)
        form.delete('profile_file')
        savedFields.current = form
        markDirty(false)
        setSaved(true)
        if (photoInput.current) photoInput.current.value = ''
        setFile(undefined)
        await refresh()
      })
    }}>
      <fieldset className="edit-form" disabled={action.pending}><div className="profile-photo">
        <button type="button" className="profile-photo-trigger" aria-label="내 정보 사진 변경" aria-describedby="profile-photo-hint" onClick={() => photoInput.current?.click()} disabled={action.pending}>
          <Avatar name={name} src={preview || member.profile_url || undefined} />
          <span className="profile-photo-edit" aria-hidden="true">✎</span>
        </button>
        <div>
          <button type="button" className="photo-choose" ref={photoButton} onClick={() => photoInput.current?.click()}>사진 변경</button>
          {filename && <small role="status">미리보기 · {filename}</small>}
          <small className="field-hint" id="profile-photo-hint">JPG·PNG·WebP·GIF, 5MB 이하. 기존 사진은 새 사진으로 교체할 수 있어요.</small>
          {filename && <button type="button" onClick={event => {
            if (photoInput.current) photoInput.current.value = ''
            setFile(undefined)
            setPhotoError('')
            photoButton.current?.focus()
            const form = event.currentTarget.closest('form')
            markDirty(form ? fieldsChanged(new FormData(form)) : false)
          }}>선택한 사진 취소</button>}
          {photoError && <p className="status-feedback is-error" role="alert">{photoError}</p>}
          <input hidden ref={photoInput} type="file" name="profile_file" accept="image/jpeg,image/png,image/webp,image/gif"
            onChange={event => {
              const file = event.currentTarget.files?.[0]
              if (file && (file.size > 5 * 1024 * 1024 || !['image/jpeg', 'image/png', 'image/webp', 'image/gif'].includes(file.type))) {
                event.currentTarget.value = ''
                setFile(undefined)
                setPhotoError('JPG·PNG·WebP·GIF 형식이고 5MB 이하인 사진을 골라 주세요.')
                return
              }
              setPhotoError('')
              setFile(file)
            }} />
        </div>
      </div>
      <label className="profile-wide">이메일<input type="email" value={member.email} readOnly aria-describedby="profile-email-hint" />
        <small className="field-hint" id="profile-email-hint">로그인과 초대에 쓰는 이메일이라 여기서는 바꿀 수 없어요.</small></label>
      <label>이름 (필수)<input name="username" defaultValue={member.username ?? ''} required pattern=".*\S.*" title="공백 외의 내용을 입력해 주세요." /></label>
      <label>소속 (선택)<input name="organization" defaultValue={member.organization ?? ''} /></label>
      <label className="profile-wide">소개 (선택)<textarea rows={3} name="detail" defaultValue={member.detail ?? ''} /></label>
      </fieldset>
      {action.error && <p className="status-feedback is-error" role="alert">{action.error}</p>}
      {saved && <p className="status-feedback" role="status">내 정보를 저장했어요.</p>}
      <div className="actions form-footer">
        {!saved && !dirty && !action.pending && <small className="field-hint" id="profile-save-hint">바꾼 내용이 없어요.</small>}
        <button type="button" disabled={!dirty || action.pending} onClick={event => undo(event.currentTarget.form!)}>변경 취소</button>
        <button className="primary" disabled={action.pending || !dirty} aria-describedby={!saved && !dirty && !action.pending ? 'profile-save-hint' : undefined}>{action.pending ? '저장 중' : '저장'}</button>
      </div>
    </form>
    </section>
    <section className="account-actions"><h2>계정 관리</h2>
      <p className="muted">알림 설정과 회원 탈퇴는 설정 탭에서 관리해요.</p>
      <button type="button" onClick={() => {
        document.querySelector<HTMLButtonElement>('[data-open-privacy]')?.click()
      }}>계정 삭제 방법 보기</button>
      <button type="button" disabled={action.pending} onClick={() => {
        if (!dirtyRef.current || confirm('저장하지 않은 변경 사항을 버리고 로그아웃할까요?')) logout()
      }}>로그아웃</button>
      <a href={returnTo ?? '#home'}>이전 화면</a>
    </section>
  </div>
}
