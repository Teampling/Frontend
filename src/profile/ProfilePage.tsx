import { useLayoutEffect, useRef, useState } from 'react'
import { updateMe } from '../api/members'
import { useApiAction } from '../api/useApiAction'
import { useAuth } from '../app/AuthProvider'
import { registerProfileNavigationGuard } from '../app/useHashRoute'
import { Avatar } from '../shared/ui/Avatar'
import { FormPanel } from '../shared/ui/FormFields'
import { ProfilePortfolio } from './ProfilePortfolio'
import type { PortfolioProps } from './ProfilePortfolio'
import './portfolio.css'

type Props = PortfolioProps & { returnTo?: string; portfolio?: boolean }

export function ProfilePage({ returnTo, portfolio, ...props }: Props) {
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
  const savedFields = useRef<FormData>(null)
  const [filename, setFilename] = useState('')
  const [photoError, setPhotoError] = useState('')
  const [saved, setSaved] = useState(false)
  // The hash guard has already confirmed discarding the form before switching views.
  useLayoutEffect(() => {
    if (!portfolio) return
    dirtyRef.current = false
    savedFields.current = null
    setDirty(false)
    setFilename('')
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

  return <><FormPanel title="내 정보">
    <form className="edit-form" onChange={event => {
      const data = new FormData(event.currentTarget)
      setSaved(false)
      markDirty(!!photoInput.current?.files?.length || fieldsChanged(data))
    }} onSubmit={event => {
      event.preventDefault()
      const form = new FormData(event.currentTarget)
      const file = photoInput.current?.files?.[0]
      if (!file) form.delete('profile_file')
      setSaved(false)
      void action.run(async () => {
        await updateMe(member.id, form)
        savedFields.current = form
        markDirty(false)
        setSaved(true)
        if (photoInput.current) photoInput.current.value = ''
        setFilename('')
        await refresh()
      })
    }}>
      <a className="profile-portfolio-link" href="#account/portfolio">기여 포트폴리오</a>
      <fieldset className="edit-form" disabled={action.pending}><div className="profile-photo">
        <button type="button" className="profile-photo-trigger" aria-label="내 정보 사진 변경" aria-describedby="profile-photo-hint" onClick={() => photoInput.current?.click()} disabled={action.pending}>
          <Avatar name={name} src={member.profile_url ?? undefined} />
          <span className="profile-photo-edit" aria-hidden="true">✎</span>
        </button>
        <div>
          <strong>내 정보 사진 (선택)</strong>
          <small>{filename || '사진을 눌러 바꿀 수 있어요.'}</small>
          <small className="field-hint" id="profile-photo-hint">JPG·PNG·WebP·GIF, 5MB 이하만 올릴 수 있어요. 사진 삭제는 아직 지원하지 않아 새 사진으로만 바꿀 수 있어요.</small>
          {filename && <button type="button" onClick={event => {
            if (photoInput.current) photoInput.current.value = ''
            setFilename('')
            setPhotoError('')
            const form = event.currentTarget.closest('form')
            markDirty(form ? fieldsChanged(new FormData(form)) : false)
          }}>선택한 사진 취소</button>}
          {photoError && <p className="status-feedback is-error" role="alert">{photoError}</p>}
          <input hidden ref={photoInput} type="file" name="profile_file" accept="image/jpeg,image/png,image/webp,image/gif"
            onChange={event => {
              const file = event.currentTarget.files?.[0]
              if (file && (file.size > 5 * 1024 * 1024 || !['image/jpeg', 'image/png', 'image/webp', 'image/gif'].includes(file.type))) {
                event.currentTarget.value = ''
                setFilename('')
                setPhotoError('JPG·PNG·WebP·GIF 형식이고 5MB 이하인 사진을 골라 주세요.')
                return
              }
              setPhotoError('')
              setFilename(file?.name ?? '')
            }} />
        </div>
      </div>
      <label>이메일<input type="email" value={member.email} readOnly aria-describedby="profile-email-hint" />
        <small className="field-hint" id="profile-email-hint">로그인과 초대에 쓰는 이메일이라 여기서는 바꿀 수 없어요.</small></label>
      <label>이름 (필수)<input name="username" defaultValue={member.username ?? ''} required pattern=".*\S.*" title="공백 외의 내용을 입력해 주세요." /></label>
      <label>소속 (선택)<input name="organization" defaultValue={member.organization ?? ''} /></label>
      <label>소개 (선택)<textarea name="detail" defaultValue={member.detail ?? ''} /></label>
      </fieldset>
      {action.error && <p className="status-feedback is-error" role="alert">{action.error}</p>}
      {saved && <p className="status-feedback" role="status">내 정보를 저장했어요.</p>}
      <div className="actions form-footer">
        {!dirty && !action.pending && <small className="field-hint" id="profile-save-hint">바꾼 내용이 없어요.</small>}
        <button className="primary" disabled={action.pending || !dirty} aria-describedby={!dirty && !action.pending ? 'profile-save-hint' : undefined}>{action.pending ? '저장 중' : '저장'}</button>
        <a href={returnTo ?? '#home'}>이전 화면</a>
      </div>
    </form>
  </FormPanel>
    <section className="account-actions"><h2>계정 관리</h2>
      <p className="muted">계정 삭제(탈퇴)는 아래 개인정보 안내에 적힌 연락처로 요청해 주세요.</p>
      <button type="button" onClick={() => {
        const guide = document.querySelector<HTMLDetailsElement>('.public-guide details')
        if (guide) {
          guide.open = true
          guide.scrollIntoView({ behavior: 'smooth', block: 'start' })
          guide.querySelector('summary')?.focus()
        }
      }}>계정 삭제 방법 보기</button>
      <button type="button" disabled={action.pending} onClick={() => {
        if (!dirtyRef.current || confirm('저장하지 않은 변경 사항을 버리고 로그아웃할까요?')) logout()
      }}>로그아웃</button>
    </section></>
}