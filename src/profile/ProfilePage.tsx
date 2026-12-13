import { useLayoutEffect, useRef, useState } from 'react'
import { updateMe } from '../api/members'
import { useApiAction } from '../api/useApiAction'
import { useAuth } from '../app/AuthProvider'
import { registerProfileNavigationGuard } from '../app/useHashRoute'
import { Avatar } from '../shared/ui/Avatar'
import { FormPanel } from '../shared/ui/FormFields'

export function ProfilePage({ returnTo }: { returnTo?: string }) {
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
  const [saved, setSaved] = useState(false)
  if (!member) return null
  const name = member.username || member.email
  function markDirty(value: boolean) {
    dirtyRef.current = value
    setDirty(value)
  }

  return <><FormPanel title="프로필">
    <form className="edit-form" onChange={event => {
      const data = new FormData(event.currentTarget)
      setSaved(false)
      markDirty(!!photoInput.current?.files?.length || (['username', 'organization', 'detail'] as const)
        .some(key => {
          const value = member[key] ?? ''
          const initialValue = key === 'detail' ? value.replace(/\r\n?/g, '\n') : value.replace(/[\r\n]/g, '')
          return data.get(key) !== (savedFields.current?.get(key) ?? initialValue)
        }))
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
      <fieldset className="edit-form" disabled={action.pending}><div className="profile-photo">
        <button type="button" className="profile-photo-trigger" aria-label="프로필 사진 변경" onClick={() => photoInput.current?.click()} disabled={action.pending}>
          <Avatar name={name} src={member.profile_url ?? undefined} />
          <span className="profile-photo-edit" aria-hidden="true">✎</span>
        </button>
        <div>
          <strong>프로필 사진</strong>
          <small>{filename || '사진을 눌러 변경하세요.'}</small>
          <input hidden ref={photoInput} type="file" name="profile_file" accept="image/jpeg,image/png,image/webp"
            onChange={event => setFilename(event.currentTarget.files?.[0]?.name ?? '')} />
        </div>
      </div>
      <label>이메일<input type="email" value={member.email} readOnly /></label>
      <label>이름<input name="username" defaultValue={member.username ?? ''} required pattern=".*\S.*" title="공백 외의 내용을 입력하세요." /></label>
      <label>소속<input name="organization" defaultValue={member.organization ?? ''} /></label>
      <label>소개<textarea name="detail" defaultValue={member.detail ?? ''} /></label>
      </fieldset>
      <p className="status-feedback is-error" role="status">{action.error}</p>
      {saved && <p className="status-feedback" role="status">프로필을 저장했습니다.</p>}
      <div className="actions form-footer">
        <button className="primary" disabled={action.pending}>{action.pending ? '저장 중' : '저장'}</button>
        <a href={returnTo ?? '#home'}>이전 화면</a>
      </div>
    </form>
  </FormPanel>
    <section className="account-actions"><h2>계정 관리</h2>
      <button type="button" disabled={action.pending} onClick={() => {
        if (!dirtyRef.current || confirm('저장하지 않은 변경 사항을 버리고 로그아웃할까요?')) logout()
      }}>로그아웃</button>
    </section></>
}
