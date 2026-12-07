import { createAuthenticatedHandler, type ApiEnv } from '../server/authenticatedApi.js'
import { readCommunity } from '../server/communityRead.js'
import { writeCommunity } from '../server/communityWrite.js'

export function createCommunityHandler(env: () => ApiEnv) {
  return createAuthenticatedHandler(env, {
    name: 'Community Board',
    connectionError: 'Community Board is unavailable.',
    read: readCommunity,
    write: writeCommunity,
  })
}

export default createCommunityHandler(() => process.env)
