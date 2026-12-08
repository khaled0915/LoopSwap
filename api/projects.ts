import { createAuthenticatedHandler, type ApiEnv } from '../server/authenticatedApi.js'
import { readProjectsSnapshot, writeProjects } from '../server/projectStore.js'

export function createProjectsHandler(env: () => ApiEnv) {
  return createAuthenticatedHandler(env, {
    name: 'Project Partner Finder',
    connectionError: 'Project Partner Finder is unavailable.',
    read: readProjectsSnapshot,
    write: (db,userId,requestId,command) => writeProjects(db,userId,requestId,command,env().GEMINI_API_KEY),
  })
}

export default createProjectsHandler(() => process.env)
