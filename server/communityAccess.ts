import type { User } from '@supabase/supabase-js'
import type { PoolClient } from 'pg'
import { isStudentEmail } from '../src/lib/studentEmail.js'
import { findActor } from './exchangeAccess.js'
import { ApiError } from './exchangeInput.js'

export async function requireCommunityActor(db: PoolClient, userId: string, user: User) {
  const actor = await findActor(db,userId)
  if (!actor) throw new ApiError(403,'Set your display name first.')
  if (actor.workspace === 'campus' && (!user.email_confirmed_at || !isStudentEmail(user.email))) {
    throw new ApiError(403,'Sign in with a verified AIUB student email to use the campus Community Board.')
  }
  return actor
}
