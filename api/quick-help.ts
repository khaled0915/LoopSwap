import { createAuthenticatedHandler, type ApiEnv } from '../server/authenticatedApi.js'
import { readQuickHelp, writeQuickHelp } from '../server/quickHelpStore.js'

export function createQuickHelpHandler(env: () => ApiEnv) {
  return createAuthenticatedHandler(env, {
    name: 'Quick Help',
    connectionError: 'Quick Help is unavailable.',
    read: readQuickHelp,
    write: writeQuickHelp,
  })
}

export default createQuickHelpHandler(() => process.env)
