import { createAuthenticatedHandler, type ApiEnv } from '../server/authenticatedApi.js'
import { readAssistantSnapshot, writeAssistant } from '../server/assistantStore.js'

export function createAssistantHandler(env: () => ApiEnv) {
  return createAuthenticatedHandler(env, {
    name: 'copilot',
    connectionError: 'The copilot is unavailable.',
    read: readAssistantSnapshot,
    write: (db,userId,requestId,command) => writeAssistant(db,userId,requestId,command,{ gemini: env().GEMINI_API_KEY, kimi: env().KIMI_API_KEY, kimiBaseUrl: env().KIMI_BASE_URL, kimiModel: env().KIMI_MODEL }),
  })
}

export default createAssistantHandler(() => process.env)
