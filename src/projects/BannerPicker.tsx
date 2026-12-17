import { useEffect, useState } from 'react'
import type { Project } from '../data'
import { Banner, themeFor, themes } from '../shared/ui/Banner'

const labels = { loop: '둥근 고리', wave: '물결', bloom: '꽃잎', orbit: '궤도', fold: '접힌 면', grid: '격자' }

export type CoverChoice = File | null | undefined

function Preview({ file }: { file: File }) {
  const [url, setUrl] = useState<string>()
  useEffect(() => {
    const next = URL.createObjectURL(file)
    setUrl(next)
    return () => URL.revokeObjectURL(next)
  }, [file])
  return <img className="cover-preview" alt="선택한 프로젝트 표지 미리보기" src={url} />
}

export function BannerPicker({ project, choice, onSelect, disabled }: {
  project?: Project; choice?: CoverChoice; onSelect: (file: CoverChoice) => void; disabled?: boolean
}) {
  const [error, setError] = useState('')
  const selected = project ? themeFor(project) : 'loop'
  return <fieldset className="team-picker" disabled={disabled}>
    <legend>프로젝트 표지 <small>모든 팀원에게 보여요.</small></legend>
    <section className="cover-upload">
      {choice ? <Preview file={choice} /> : project?.cover_id && choice !== null &&
        <span className="team-art"><Banner project={project} /></span>}
      <label>사진 올리기<input type="file" accept="image/jpeg,image/png,image/webp" onChange={event => {
        const file = event.target.files?.[0]
        event.target.value = ''
        if (!file) return
        setError('')
        if (!['image/jpeg', 'image/png', 'image/webp'].includes(file.type) || !file.size || file.size > 10 * 1024 * 1024) {
          onSelect(undefined)
          setError('10MB 이하의 JPG, PNG, WebP 이미지를 선택해 주세요.')
        } else onSelect(file)
      }} /></label>
      <small>JPG, PNG, WebP · 최대 10MB. 저장하기 전에는 팀에 공개되지 않아요.</small>
      {error && <p role="alert">{error}</p>}
      {choice && <span>{choice.name}</span>}
      {choice === null && <span role="status">저장하면 사진 대신 아래 배너가 보여요.</span>}
      {choice !== undefined && <button type="button" onClick={() => onSelect(undefined)}>선택 취소</button>}
      {project?.cover_id && choice !== null && <button type="button" onClick={() => onSelect(null)}>사진 대신 배너 쓰기</button>}
    </section>
    <small>표지 사진이 없을 때 쓸 배너</small>
    <div>{themes.map(banner => <label key={banner}>
      <span className="team-art"><Banner project={{ id: project?.id ?? 'new', banner }} /></span>
      <span><input type="radio" name="banner" value={banner} defaultChecked={selected === banner} aria-label={`${labels[banner]} 배너`} /> {labels[banner]}</span>
    </label>)}</div>
  </fieldset>
}
