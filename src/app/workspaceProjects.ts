import { createContext } from 'react'
import type { Project } from '../data'

// Undefined means a collection is rendered outside the workspace, not that membership is empty.
export const WorkspaceProjects = createContext<readonly Project[] | undefined>(undefined)