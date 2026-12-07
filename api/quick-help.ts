import { createAuthenticatedHandler, type ApiEnv } from '../server/authenticatedApi.js'
import { readQuickHelp, writeQuickHelp } from '../server/quickHelpStore.js'

export function createQuickHelpHandler(env: () => ApiEnv) {
  return createAuthenticatedHandler(env, {
    name: 'Quick Help',
    connectionError: 'Quick Help is unavailable.',
    read: readQuickHelp,
    write: (db,userId,requestId,command) => writeQuickHelp(db,userId,requestId,command,env().GEMINI_API_KEY),
  })
}

export default createQuickHelpHandler(() => process.env)
