import { useEffect, useState } from 'react'
import { apiBlob } from '../../api/client'
import { coverPath } from '../../api/projects'
import type { Project } from '../../data'

export const themes = ['loop', 'wave', 'bloom', 'orbit', 'fold', 'grid'] as const
export function themeFor(project: Pick<Project, 'id' | 'banner'>) {
  const key = Array.from(project.id).reduce((sum, char) => (sum * 31 + char.charCodeAt(0)) >>> 0, 0)
  return themes.find(t => t === project.banner) ?? themes[key % themes.length]
}

type Artwork = Pick<Project, 'id' | 'banner' | 'cover_id'>

function CoverImage({ projectId }: { projectId: string }) {
  const [src, setSrc] = useState<string>()
  useEffect(() => {
    const controller = new AbortController()
    let url: string | undefined
    void apiBlob(coverPath(projectId), controller.signal).then(blob => {
      if (!controller.signal.aborted && /^image\/(jpeg|png|webp)$/i.test(blob.type)) {
        url = URL.createObjectURL(blob)
        setSrc(url)
      }
    }, () => { /* Keep the project's artwork if membership or the cover changed. */ })
    return () => { controller.abort(); if (url) URL.revokeObjectURL(url) }
  }, [projectId])
  return src ? <img alt="" className="project-cover-photo" src={src} onError={() => setSrc(undefined)} /> : null
}

export function ProjectImage({ project }: { project: Artwork }) {
  return project.cover_id ? <CoverImage key={`${project.id}:${project.cover_id}`} projectId={project.id} /> : null
}

export function Banner({ project }: { project: Artwork }) {
  const theme = themeFor(project)
  return <span className="studio-banner" aria-hidden="true" data-banner={theme}>
    {theme !== 'loop' && <svg viewBox="0 0 420 140" preserveAspectRatio="xMidYMid slice" fill="none">
      {theme === 'wave' && Array.from({ length: 22 }, (_, i) => <path key={i} stroke="#a6c4ff" strokeWidth="1.5"
        d={`M0 ${35+i*2} C75 ${22+i*2},93 ${150-i*1.5},146 ${69+i*.6} S184 ${-80+i*4},280 ${53+i*1.8} S326 ${110+i*3},445 ${12+i*3}`} />)}
      {theme === 'bloom' && <g transform="translate(226 65)" fill="#184b3c">
        {Array.from({length: 20}, (_, i) => <ellipse key={i} rx="14" ry="74" cy="-34" transform={`rotate(${i*18})`} />)}
        <circle r="30" fill="#cff08c" />
      </g>}
      {theme === 'orbit' && Array.from({length: 24}, (_, i) => <ellipse key={i} rx="145" ry="45" cx="225" cy="64"
        transform={`rotate(${i*6} 225 64)`} stroke="#ffc9bf" strokeWidth="2" />)}
      {theme === 'fold' && Array.from({length: 14}, (_, i) => <path key={i} transform={`translate(${i*21} 0)`}
        fill={i%2 ? '#ffd675' : '#ff7147'} d="M65 -45 L115 70 L90 200 L115 165 L137 70 L80 -60Z" />)}
      {theme === 'grid' && Array.from({length: 13}, (_, i) => <rect key={i} x={130+i*6} y={-38+i*6} width={225-i*12} height={225-i*12}
        transform={`rotate(${i*4} 242 74)`} stroke="#9bdad5" strokeWidth="3" />)}
    </svg>}
    <ProjectImage project={project} />
  </span>
}
