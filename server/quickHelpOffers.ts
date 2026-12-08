import type { PoolClient } from 'pg'
import type { Workspace } from './exchangeAccess.js'
import { ApiError } from './exchangeInput.js'

// Community visibility is pure derivation: nothing stores it. A request is public when it
// is open and unclaimed, no invitation queue is live, and no registered helper could still
// be invited. Declined helpers drop out of the candidate set, so a fully declined queue
// falls back to public on its own; cancelled or expired rows stay re-invitable and keep it private.
// The fragments below expect the request aliased as q, the active claim as c, and the
// candidate predicates expanded by the caller (they reference the capabilities alias h).
export const liveQueue = `exists (select 1 from loopswap.quick_help_invitations i
  where i.workspace_id=q.workspace_id and i.help_request_id=q.id and i.status='pending' and i.respond_by>now())`

export function communityVisible(candidateExistsSql: string, hasTime: string) {
  return `q.cancelled_at is null and c.id is null and ${hasTime}
    and not ${liveQueue} and not (${candidateExistsSql})`
}

// When an offer is accepted the other pending offers lose their chance. Rejected and
// accepted rows stay as honest history, mirroring the invitation statuses.
export async function closeOffers(db: PoolClient, workspace: Workspace, requestId: string, exceptStudent: string | null = null) {
  await db.query(`
    update loopswap.quick_help_offers set status='cancelled', responded_at=clock_timestamp()
    where workspace_id=$1 and help_request_id=$2 and status='pending' and student_id is distinct from $3`,
  [workspace,requestId,exceptStudent])
}

export async function notifyOffer(db: PoolClient, workspace: Workspace, requestId: string, studentId: string) {
  await db.query(`
    insert into loopswap.quick_help_notifications(workspace_id,user_id,help_request_id,kind,title,body,deliver_after)
    select q.workspace_id, q.requester_id, q.id, 'offer',
      sp.display_name || ' offered to help', q.title, now()
    from loopswap.quick_help_requests q
    join loopswap.profiles sp on sp.workspace_id=q.workspace_id and sp.user_id=$3
    where q.workspace_id=$1 and q.id=$2`, [workspace,requestId,studentId])
}

export async function notifyOfferAccepted(db: PoolClient, workspace: Workspace, requestId: string, studentId: string) {
  await db.query(`
    insert into loopswap.quick_help_notifications(workspace_id,user_id,help_request_id,kind,title,body,deliver_after)
    select q.workspace_id, $3, q.id, 'offer_accepted',
      rp.display_name || ' accepted your offer', q.title, now()
    from loopswap.quick_help_requests q
    join loopswap.profiles rp on rp.workspace_id=q.workspace_id and rp.user_id=q.requester_id
    where q.workspace_id=$1 and q.id=$2`, [workspace,requestId,studentId])
}

export function offerError() {
  return new ApiError(409,'You have already submitted an offer for this request.')
}
