import { aiKeys } from '../server/aiCompletion.js'
import { createAuthenticatedHandler, type ApiEnv } from '../server/authenticatedApi.js'
import { readQuickHelp, writeQuickHelp } from '../server/quickHelpStore.js'

export function createQuickHelpHandler(env: () => ApiEnv) {
  return createAuthenticatedHandler(env, {
    name: 'Quick Help',
    connectionError: 'Quick Help is unavailable.',
    read: readQuickHelp,
    write: (db,userId,requestId,command,newAccount) => writeQuickHelp(db,userId,requestId,command,newAccount,aiKeys(env())),
  })
}

export default createQuickHelpHandler(() => process.env)
