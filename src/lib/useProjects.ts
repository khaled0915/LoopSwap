import type { ProjectCommand, ProjectsSnapshot } from './projectContract'
import { usePrivateSnapshot } from './usePrivateSnapshot'

const api = {
  path: '/api/projects',
  area: 'Project Partner Finder',
  unavailable: 'Project Partner Finder is unavailable.',
  failure: 'The Project Partner Finder request failed.',
}

export function useProjects(token: string, enabled: boolean) {
  return usePrivateSnapshot<ProjectsSnapshot, ProjectCommand>(api,token,enabled)
}

export type ProjectsConnection = Omit<ReturnType<typeof useProjects>, 'snapshot'> & {
  snapshot?: Pick<ProjectsSnapshot, 'projects' | 'notifications'>
}
