import { useRef, useState } from 'react'
import { useStored } from '../shared/storage'
import { Avatar } from '../shared/ui/Avatar'
import { FormPanel, readFields } from '../shared/ui/FormFields'

function ProfilePhoto({ name, photo, onChange }: { name: string; photo?: string; onChange: (value: string) => void }) {
  const [feedback, setFeedback] = useState('')
  const upload = useRef(0)
  const photoInput = useRef<HTMLInputElement>(null)
  const photoButton = useRef<HTMLButtonElement>(null)
  return <div className="profile-photo">
    <button type="button" className="profile-photo-trigger" ref={photoButton}
      aria-label={photo ? '프로필 사진 변경' : '프로필 사진 추가'} onClick={() => photoInput.current?.click()}>
      <Avatar name={name} src={photo} />
      <span className="profile-photo-edit" aria-hidden="true">✎</span>
    </button>
    <div>
      <strong>프로필 사진</strong>
      <small>사진을 눌러 {photo ? '변경' : '추가'}하세요.</small>
      <input hidden ref={photoInput} type="file" accept="image/jpeg,image/png,image/webp" onChange={async event => {
        const file = event.currentTarget.files?.[0]
        if (!file) return
        const request = ++upload.current
        event.currentTarget.value = ''
        if (!['image/jpeg', 'image/png', 'image/webp'].includes(file.type) || file.size > 8 * 1024 * 1024) {
          setFeedback('8MB 이하 JPG, PNG 또는 WebP 사진을 선택하세요.')
          return
        }
        try {
          const bitmap = await createImageBitmap(file)
          const canvas = document.createElement('canvas')
          canvas.width = canvas.height = 192
          const size = Math.min(bitmap.width, bitmap.height)
          const context = canvas.getContext('2d')
          context?.drawImage(bitmap, (bitmap.width - size) / 2, (bitmap.height - size) / 2, size, size, 0, 0, 192, 192)
          bitmap.close()
          if (!context) throw new Error('Image preview unavailable')
          if (request === upload.current) {
            onChange(canvas.toDataURL('image/jpeg', .84))
            setFeedback('사진을 이 브라우저에 저장했어요.')
          }
        } catch {
          if (request === upload.current) setFeedback('사진을 읽을 수 없어요. 다른 파일을 선택하세요.')
        }
      }} />
      {photo && <button className="profile-photo-remove" type="button" onClick={() => {
        upload.current++; onChange(''); setFeedback('사진을 삭제했어요.'); photoButton.current?.focus()
      }}>사진 삭제</button>}
      <small role="status">{feedback}</small>
    </div>
  </div>
}

export function ProfilePage({ name, photo, setName, setPhoto }: {
  name: string; photo: string; setName: (name: string) => boolean; setPhoto: (photo: string) => void
}) {
  const [profile, setProfile] = useStored('profile-details', { organization: '', detail: '' })
  const [draft, setDraft] = useState(() => ({ name, ...profile }))
  const [exampleStatus, setExampleStatus] = useState('')
  return <FormPanel title="프로필" onClose={() => { location.hash = '#home' }}>
    <form className="edit-form" onSubmit={event => {
      const field = readFields(event)
      const nextName = field('name')
      if (!nextName) return
      if (!setName(nextName)) return
      setProfile({ organization: field('organization'), detail: field('detail') })
      location.hash = '#home'
    }}>
      <ProfilePhoto name={name} photo={photo} onChange={setPhoto} />
      <button type="button" onClick={() => {
        setDraft({
          name: '[예시] 여러 기기에서 협업 화면과 접근성을 확인하는 사용자 경험 검토 담당 한서윤',
          organization: '[예시] 제품 운영과 모바일 접근성 점검을 함께 맡는 팀플링 사용자 경험 검토 조직',
          detail: '[예시 소개] 처음 참여한 팀원이 공지와 업무를 찾고 모바일에서 대화를 이어가는 흐름을 확인합니다.\n\n읽던 위치를 잃거나 긴 이름이 잘리는 화면이 있다면 사용 기기와 확인한 경로를 남겨 주세요.',
        })
        setExampleStatus('예시를 폼에 채웠어요. 저장을 누르기 전에는 프로필에 반영되지 않습니다.')
      }}>긴 글 예시 채우기</button>
      <p className="status-feedback" role="status">{exampleStatus}</p>
      <label>이름<input name="name" pattern=".*\S.*" title="공백 외의 내용을 입력하세요." value={draft.name} onChange={event => setDraft({ ...draft, name: event.target.value })} required /></label>
      <label>소속<input name="organization" value={draft.organization} onChange={event => setDraft({ ...draft, organization: event.target.value })} /></label>
      <label>소개<textarea name="detail" value={draft.detail} onChange={event => setDraft({ ...draft, detail: event.target.value })} /></label>
      <div className="actions form-footer"><button className="primary">저장</button></div>
    </form>
  </FormPanel>
}
