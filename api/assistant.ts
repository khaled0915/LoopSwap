import { aiKeys } from '../server/aiCompletion.js'
import { createAuthenticatedHandler, type ApiEnv } from '../server/authenticatedApi.js'
import { readAssistantSnapshot, writeAssistant } from '../server/assistantStore.js'

export function createAssistantHandler(env: () => ApiEnv) {
  return createAuthenticatedHandler(env, {
    name: 'copilot',
    connectionError: 'The copilot is unavailable.',
    read: (db,userId,_request,newAccount) => readAssistantSnapshot(db,userId,newAccount),
    write: (db,userId,requestId,command,newAccount) => writeAssistant(db,userId,requestId,command,newAccount,aiKeys(env())),
  })
}

export default createAssistantHandler(() => process.env)
