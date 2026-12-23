import { createHash } from 'node:crypto'
import type { PoolClient } from 'pg'
import type { CampusSnapshot } from '../src/lib/campusContract.js'
import type { Profile } from '../src/lib/skillExchange.js'
import { ApiError } from './exchangeInput.js'

export type Workspace = CampusSnapshot['workspace']
type Actor = Profile & { workspace: Workspace }

export async function findActor(db: PoolClient, userId: string) {
  const { rows } = await db.query<Actor>(`
    select user_id id, display_name name, workspace_id workspace from loopswap.profiles where user_id=$1`, [userId])
  return rows[0]
}

export async function requireActor(db: PoolClient, userId: string) {
  const actor = await findActor(db,userId)
  if (!actor) throw new ApiError(403,'Set your display name first.')
  return actor
}

export async function recordRequest(db: PoolClient, userId: string, requestId: string, command: object) {
  const fingerprint = createHash('sha256').update(JSON.stringify(command)).digest('hex')
  const { rowCount } = await db.query(`
    insert into loopswap.requests(user_id,request_id,fingerprint) values ($1,$2,$3) on conflict do nothing`,
  [userId,requestId,fingerprint])
  if (rowCount) return true

  const { rows } = await db.query<{ fingerprint: string }>(
    'select fingerprint from loopswap.requests where user_id=$1 and request_id=$2',[userId,requestId])
  if (rows[0]?.fingerprint !== fingerprint) throw new ApiError(409,'Request ID was already used.')
  return false
}
