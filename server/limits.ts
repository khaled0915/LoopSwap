import type { PoolClient } from 'pg'
import { assistantDailyLimit } from '../src/lib/assistantContract.js'
import { communityLimits } from '../src/lib/communityContract.js'
import type { Workspace } from './exchangeAccess.js'
import { ApiError } from './exchangeInput.js'

// Every limit counts rows the student has already saved, so it holds across all server instances.
// $1 is the workspace and $2 the student.
type Limit = { rows: string; max: number; what: string; per: string }
const recent = (table: string, owner: string, time: string, period: string) =>
  `select count(*) from loopswap.${table} where workspace_id=$1 and ${owner}=$2 and ${time} > now()-interval '${period}'`
const swapPosts = recent('intents','user_id','created_at','1 hour')

export const limits = {
  // Posts and direct requests are the same kind of row, so each limit counts both together.
  swapPost: { rows: swapPosts, max: 5, what: 'swap posts', per: 'an hour' },
  directRequest: { rows: swapPosts, max: 10, what: 'swap requests', per: 'an hour' },
  helpRequest: { rows: recent('quick_help_requests','requester_id','created_at','1 hour'), max: 5, what: 'help requests', per: 'an hour' },
  helpOffer: { rows: recent('quick_help_offers','student_id','created_at','1 hour'), max: 10, what: 'help offers', per: 'an hour' },
  projectPost: { rows: recent('project_posts','owner_id','created_at','1 hour'), max: 3, what: 'project posts', per: 'an hour' },
  application: { rows: recent('project_applications','applicant_id','created_at','1 hour'), max: 10, what: 'applications', per: 'an hour' },
  communityPost: { rows: recent('community_posts','author_id','created_at','1 hour'), max: communityLimits.postsPerHour, what: 'community posts', per: 'an hour' },
  communityReply: { rows: recent('community_replies','author_id','created_at','10 minutes'), max: communityLimits.repliesPerTenMinutes, what: 'community replies', per: 'every 10 minutes' },
  communityReport: { rows: recent('community_reports','reporter_id','created_at','1 day'), max: communityLimits.reportsPerDay, what: 'reports', per: 'a day' },
  chatMessage: { rows: `(${recent('messages','user_id','sent_at','1 minute')}) + (${recent('quick_help_messages','sender_id','sent_at','1 minute')})
    + (${recent('project_messages','author_id','created_at','1 minute')})`, max: 30, what: 'messages', per: 'a minute' },
  jarvisMessage: { rows: recent('assistant_messages',"role='user' and user_id",'created_at','1 day'), max: assistantDailyLimit, what: 'Jarvis messages', per: 'a day' },
} satisfies Record<string,Limit>
export type LimitName = keyof typeof limits

// Accounts in their first 24 hours get half of every limit.
export function allowance(name: LimitName, newAccount: boolean) {
  return newAccount ? Math.ceil(limits[name].max / 2) : limits[name].max
}

export async function used(db: PoolClient, workspace: Workspace, userId: string, name: LimitName) {
  const { rows: [{ total }] } = await db.query<{ total: number }>(`select ((${limits[name].rows}))::int total`,[workspace,userId])
  return total
}

// One student's limited writes run one at a time. Take this before any row lock, so requests cannot deadlock.
export async function lockStudent(db: PoolClient, workspace: Workspace, userId: string) {
  await db.query('select pg_advisory_xact_lock(hashtextextended($1,0))',[`writes:${workspace}:${userId}`])
}

export async function enforceLimit(db: PoolClient, workspace: Workspace, userId: string, name: LimitName, newAccount: boolean) {
  await lockStudent(db,workspace,userId)
  const max = allowance(name,newAccount)
  if (await used(db,workspace,userId,name) < max) return
  const { what, per } = limits[name]
  throw new ApiError(429,`You have reached the limit of ${max} ${what} ${per}. Please try again later.`
    + (newAccount ? ' Limits are lower during your first day.' : ''))
}

// Help requests, project posts and applications can each lead to an AI analysis. A student's items
// beyond this number in 24 hours keep their rule-based result.
export const aiItemsPerDay = 20
export const aiItemsToday = (workspace: string, student: string) => `((select count(*) from loopswap.quick_help_requests x
    where x.workspace_id=${workspace} and x.requester_id=${student} and x.created_at > now()-interval '1 day')
  + (select count(*) from loopswap.project_posts x
    where x.workspace_id=${workspace} and x.owner_id=${student} and x.created_at > now()-interval '1 day')
  + (select count(*) from loopswap.project_applications x
    where x.workspace_id=${workspace} and x.applicant_id=${student} and x.created_at > now()-interval '1 day'))`
