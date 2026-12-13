import type { Project } from '../data'
import { Banner, themeFor, themes } from '../shared/ui/Banner'

const labels = { loop: '루프', wave: '웨이브', bloom: '블룸', orbit: '오빗', fold: '폴드', grid: '그리드' }

export function BannerPicker({ project }: { project?: Project }) {
  const selected = project ? themeFor(project) : 'loop'
  return <fieldset className="team-picker">
    <legend>팀 배너 <small>모든 팀원에게 같은 배너가 보여요.</small></legend>
    <div>{themes.map(banner => <label key={banner}>
      <span className="team-art"><Banner project={{ id: project?.id ?? 'new', banner }} /></span>
      <span><input type="radio" name="banner" value={banner} defaultChecked={selected === banner} /> {labels[banner]}</span>
    </label>)}</div>
  </fieldset>
}
