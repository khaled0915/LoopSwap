import { createAuthenticatedHandler, type ApiEnv } from '../server/authenticatedApi.js'
import { readExchange, writeExchange } from '../server/exchangeStore.js'

export function createExchangeHandler(env: () => ApiEnv) {
  return createAuthenticatedHandler(env, {
    name: 'the skill exchange',
    connectionError: 'The campus skill exchange is unavailable.',
    read: readExchange,
    write: writeExchange,
  })
}

export default createExchangeHandler(() => process.env)
