import type { Project } from '../data'
import { Banner, themeFor, themes } from '../shared/ui/Banner'

const labels = { loop: '둥근 고리', wave: '물결', bloom: '꽃잎', orbit: '궤도', fold: '접힌 면', grid: '격자' }

export function BannerPicker({ project }: { project?: Project }) {
  const selected = project ? themeFor(project) : 'loop'
  return <fieldset className="team-picker">
    <legend>팀 배너 <small>모든 팀원에게 같은 배너가 보여요.</small></legend>
    <div>{themes.map(banner => <label key={banner}>
      <span className="team-art"><Banner project={{ id: project?.id ?? 'new', banner }} /></span>
      <span><input type="radio" name="banner" value={banner} defaultChecked={selected === banner} aria-label={`${labels[banner]} 배너`} /> {labels[banner]}</span>
    </label>)}</div>
  </fieldset>
}
