import { createAuthenticatedHandler, type ApiEnv } from '../server/authenticatedApi.js'
import { readAssistantSnapshot, writeAssistant } from '../server/assistantStore.js'

export function createAssistantHandler(env: () => ApiEnv) {
  return createAuthenticatedHandler(env, {
    name: 'copilot',
    connectionError: 'The copilot is unavailable.',
    read: readAssistantSnapshot,
    write: (db,userId,requestId,command) => writeAssistant(db,userId,requestId,command,env().GEMINI_API_KEY),
  })
}

export default createAssistantHandler(() => process.env)
