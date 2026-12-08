import { createAuthenticatedHandler, type ApiEnv } from '../server/authenticatedApi.js'
import { readQuickHelp, writeQuickHelp } from '../server/quickHelpStore.js'

export function createQuickHelpHandler(env: () => ApiEnv) {
  return createAuthenticatedHandler(env, {
    name: 'Quick Help',
    connectionError: 'Quick Help is unavailable.',
    read: readQuickHelp,
    write: (db,userId,requestId,command) => writeQuickHelp(db,userId,requestId,command,{ gemini: env().GEMINI_API_KEY, kimi: env().KIMI_API_KEY, kimiBaseUrl: env().KIMI_BASE_URL, kimiModel: env().KIMI_MODEL }),
  })
}

export default createQuickHelpHandler(() => process.env)
