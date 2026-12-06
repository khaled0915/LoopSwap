import { createAuthenticatedHandler, type ApiEnv } from '../server/authenticatedApi.js'
import { readLeaderboard } from '../server/contributions.js'
import { ApiError } from '../server/exchangeInput.js'

export function createLeaderboardHandler(env: () => ApiEnv) {
  return createAuthenticatedHandler(env, {
    name: 'the leaderboard',
    connectionError: 'The leaderboard is unavailable.',
    read: (db, userId, request) => readLeaderboard(db, userId, request?.url),
    write: async () => { throw new ApiError(405, 'Contribution points cannot be changed from the app.') },
  })
}

export default createLeaderboardHandler(() => process.env)
