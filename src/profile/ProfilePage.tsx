import { useRef, useState } from 'react'
import { updateMe } from '../api/members'
import { useApiAction } from '../api/useApiAction'
import { useAuth } from '../app/AuthProvider'
import { Avatar } from '../shared/ui/Avatar'
import { FormPanel } from '../shared/ui/FormFields'

export function ProfilePage() {
  const { member, refresh, logout } = useAuth()
  const action = useApiAction()
  const photoInput = useRef<HTMLInputElement>(null)
  const [filename, setFilename] = useState('')
  const [saved, setSaved] = useState(false)
  if (!member) return null
  const name = member.username || member.email

  return <FormPanel title="프로필" onClose={() => { location.hash = '#home' }}>
    <form className="edit-form" onSubmit={event => {
      event.preventDefault()
      const form = new FormData(event.currentTarget)
      const file = photoInput.current?.files?.[0]
      if (!file) form.delete('profile_file')
      setSaved(false)
      void action.run(async () => {
        await updateMe(member.id, form)
        setSaved(true)
        if (photoInput.current) photoInput.current.value = ''
        setFilename('')
        await refresh()
      })
    }}>
      <div className="profile-photo">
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
      <p className="status-feedback is-error" role="status">{action.error}</p>
      {saved && <p className="status-feedback" role="status">프로필을 저장했습니다.</p>}
      <div className="actions form-footer">
        <button className="primary" disabled={action.pending}>{action.pending ? '저장 중' : '저장'}</button>
        <button type="button" onClick={logout}>로그아웃</button>
      </div>
    </form>
  </FormPanel>
}
