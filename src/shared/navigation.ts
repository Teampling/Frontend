import type { MouseEvent } from 'react'
import type { Project } from '../data'

export function projectUrl(project: Project, tab = 'overview') {
  return '#project/' + project.id + '/' + tab
}

export type RouteLinkClick = (event: MouseEvent<HTMLAnchorElement>) => void
