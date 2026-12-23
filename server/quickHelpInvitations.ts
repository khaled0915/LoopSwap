import type { PoolClient } from 'pg'
import type { Workspace } from './exchangeAccess.js'
import { ApiError, id } from './exchangeInput.js'

// SQL fragments below expect the request aliased as q, the active claim joined as c,
// and the viewer bound to $2.
const invitationRows = `from loopswap.quick_help_invitations i
  where i.workspace_id=q.workspace_id and i.help_request_id=q.id`

// Stored 'pending' means unanswered. The visible state derives from the row's own
// window: before activate_after the helper is still in queue, inside the window the
// invitation is waiting for them, afterwards it expired. While a claim is under review
// the queue is frozen and every unanswered row shows as queued, because windows keep
// ticking but nobody is actually being asked.
export const shownStatus = `case
  when i.status<>'pending' then i.status
  when c.id is not null then 'queued'
  when now()<i.activate_after then 'queued'
  when now()<i.respond_by then 'pending'
  else 'expired' end`

// The invitation currently asking the viewer, if any. viewerWindowOpen is the raw window
// check; viewerActiveInvitation adds the queue freeze — while the requester reviews a
// claim nobody else can answer, even if their precomputed window is ticking.
export const viewerWindowOpen = `exists (select 1 ${invitationRows}
  and i.helper_id=$2 and i.status='pending' and i.activate_after<=now() and i.respond_by>now())`
export const viewerActiveInvitation = `c.id is null and ${viewerWindowOpen}`

// Unanswered rows whose deadline is still ahead. Rows past their deadline are expired
// by derivation even though nothing rewrites them.
const unanswered = `i.status='pending' and i.respond_by>now()`

export const requesterInvitations = `coalesce((
  select jsonb_agg(jsonb_build_object('id',i.id,'helperId',i.helper_id,'helperName',ip.display_name,
    'helperProgram',idt.details->>'program','helperFaculty',idt.details->>'faculty','helperUniversity',idt.details->>'university',
    'position',i.position,'status',${shownStatus},'respondBy',i.respond_by) order by i.position)
  from loopswap.quick_help_invitations i
  join loopswap.profiles ip on ip.workspace_id=i.workspace_id and ip.user_id=i.helper_id
  left join loopswap.student_profile_details idt on idt.workspace_id=i.workspace_id and idt.user_id=i.helper_id
  where i.workspace_id=q.workspace_id and i.help_request_id=q.id),'[]'::jsonb)`
export const viewerInvitation = `(select jsonb_build_object('id',i.id,'status',${shownStatus},'respondBy',i.respond_by)
  ${invitationRows} and i.helper_id=$2)`
// Suggestions hide helpers who already answered (declined or accepted) and anyone whose
// invitation is still live. Cancelled rows were often never even presented and expired
// rows may simply have missed their window, so those helpers can be invited again.
export const neverInvited = `not exists (select 1 from loopswap.quick_help_invitations i
  where i.workspace_id=h.workspace_id and i.help_request_id=q.id and i.helper_id=h.helper_id
    and (i.status in ('declined','accepted') or (i.status='pending' and i.respond_by>now())))`

// Re-chains every unanswered row as a fresh queue starting now: the first becomes
// active immediately, the rest follow in position order. Rows whose deadline honestly
// passed before the queue stopped are left expired; callers pass the earliest deadline
// that still counts as live.
async function rechain(db: PoolClient, workspace: Workspace, requestId: string, liveAfter: string) {
  await db.query(`
    with ordered as (
      select i.id, row_number() over (order by i.position) as rn
      from loopswap.quick_help_invitations i
      where i.workspace_id=$1 and i.help_request_id=$2 and i.status='pending' and i.respond_by>$3::timestamptz
    )
    update loopswap.quick_help_invitations i
    set activate_after=now() + make_interval(mins => ((ordered.rn - 1) * i.response_mins)::int),
        respond_by=now() + make_interval(mins => (ordered.rn * i.response_mins)::int)
    from ordered
    where i.workspace_id=$1 and i.help_request_id=$2 and i.id=ordered.id`, [workspace,requestId,liveAfter])
  // Undelivered invitation notifications mirror the new activation windows. Delivered
  // ones are already in the helper's feed and stay untouched.
  await db.query(`
    update loopswap.quick_help_notifications n
    set deliver_after=i.activate_after
    from loopswap.quick_help_invitations i
    where n.workspace_id=$1 and i.workspace_id=$1 and n.invitation_id=i.id
      and i.help_request_id=$2 and n.kind='invitation' and n.deliver_after>now()`, [workspace,requestId])
}

// Notification copy is short and factual; the feed renders kind-specific icons and links.
async function notifyInvitationEvents(db: PoolClient, workspace: Workspace, requestId: string, kind: string,
  recipientSql: string, actorSql: string, invitationFilter: string, extraParams: unknown[] = []) {
  await db.query(`
    insert into loopswap.quick_help_notifications(workspace_id,user_id,help_request_id,invitation_id,kind,title,body,deliver_after)
    select i.workspace_id, ${recipientSql}, i.help_request_id, i.id, $4,
      ${actorSql} || case when $4='invitation' then ' invited you to help' when $4='accepted' then ' accepted your invitation' else ' declined your invitation' end,
      q.title, case when $4='invitation' then i.activate_after else now() end
    from loopswap.quick_help_invitations i
    join loopswap.quick_help_requests q on q.workspace_id=i.workspace_id and q.id=i.help_request_id
    join loopswap.profiles ap on ap.workspace_id=i.workspace_id and ap.user_id=(case when $4='invitation' then i.requester_id else i.helper_id end)
    where i.workspace_id=$1 and i.help_request_id=$2 and ${invitationFilter}`,
  [workspace,requestId,...extraParams,kind])
}

export async function inviteHelpers(db: PoolClient, workspace: Workspace, requestId: string, helperIds: string[],
  responseMins: number, candidateFit: string) {
  const picked = helperIds.map(id)
  // candidateFit is the same predicate that builds the requester's suggestions, so only
  // helpers whose current availability still fits can be invited. The first pick starts
  // its window immediately; the rest queue behind it in the chosen order.
  const { rowCount } = await db.query(`
    insert into loopswap.quick_help_invitations(workspace_id,help_request_id,requester_id,helper_id,position,
      response_mins,activate_after,respond_by)
    select q.workspace_id, q.id, q.requester_id, picked.helper_id,
      coalesce((select max(i.position) ${invitationRows}),0) + picked.ord, $4::integer,
      now() + make_interval(mins => ((picked.ord - 1) * $4::integer)::int), now() + make_interval(mins => (picked.ord * $4::integer)::int)
    from loopswap.quick_help_requests q
    cross join unnest($3::uuid[]) with ordinality picked(helper_id,ord)
    where q.workspace_id=$1 and q.id=$2
      and not exists (select 1 ${invitationRows} and ${unanswered})
      and exists (select 1 from loopswap.quick_help_capabilities h where h.helper_id=picked.helper_id and ${candidateFit})
    on conflict(workspace_id,help_request_id,helper_id) do update set
      status='pending', responded_at=null, sent_at=now(), position=excluded.position,
      response_mins=excluded.response_mins, activate_after=excluded.activate_after, respond_by=excluded.respond_by
      where loopswap.quick_help_invitations.status in ('cancelled','expired')
        or (loopswap.quick_help_invitations.status='pending' and loopswap.quick_help_invitations.respond_by<=now())`,
  [workspace,requestId,picked,responseMins])
  if (rowCount !== picked.length) {
    throw new ApiError(409,'Some selected helpers are no longer available. Refresh the suggestions and choose again.')
  }
  // deliver_after matches each row's window, so queued helpers are only told when their
  // turn actually starts. Resurrected rows get a fresh notification alongside any older history.
  await notifyInvitationEvents(db,workspace,requestId,'invitation','i.helper_id','ap.display_name','i.helper_id=any($3::uuid[])',[picked])
}

export async function declineInvitation(db: PoolClient, workspace: Workspace, requestId: string, helperId: string) {
  const { rowCount } = await db.query(`
    update loopswap.quick_help_invitations set status='declined', responded_at=clock_timestamp()
    where workspace_id=$1 and help_request_id=$2 and helper_id=$3 and status='pending'
      and activate_after<=now() and respond_by>now()`,
  [workspace,requestId,helperId])
  if (!rowCount) throw new ApiError(409,'This invitation is no longer waiting for your answer.')
  // A decline frees the queue early, so the remaining helpers move up right away instead
  // of waiting for the original window to end.
  await notifyInvitationEvents(db,workspace,requestId,'declined','i.requester_id','ap.display_name','i.helper_id=$3::uuid',[helperId])
  await rechain(db,workspace,requestId,new Date().toISOString())
}

export async function acceptInvitation(db: PoolClient, workspace: Workspace, requestId: string, helperId: string) {
  await db.query(`
    update loopswap.quick_help_invitations set status='accepted', responded_at=clock_timestamp()
    where workspace_id=$1 and help_request_id=$2 and helper_id=$3 and status='pending'`, [workspace,requestId,helperId])
  await notifyInvitationEvents(db,workspace,requestId,'accepted','i.requester_id','ap.display_name','i.helper_id=$3::uuid',[helperId])
}

// The requester passed on a helper who accepted: the queue resumes where it left off.
// Rows whose deadline passed before this claim started are honestly expired; everyone
// else gets a fresh chain because their windows kept ticking while nobody was asked.
export async function resumeQueue(db: PoolClient, workspace: Workspace, requestId: string, claimCreatedAt: string) {
  await rechain(db,workspace,requestId,claimCreatedAt)
}

// Once the requester confirms a helper or cancels the request, nobody else should still be asked.
export async function closeInvitations(db: PoolClient, workspace: Workspace, requestId: string) {
  await db.query(`
    update loopswap.quick_help_invitations
    set status=case when respond_by<=now() then 'expired' else 'cancelled' end, responded_at=clock_timestamp()
    where workspace_id=$1 and help_request_id=$2 and status='pending'`, [workspace,requestId])
  // Invitations that never reached their window must never surface as notifications.
  // Delivered rows stay — they are honest history.
  await db.query(`
    delete from loopswap.quick_help_notifications
    where workspace_id=$1 and help_request_id=$2 and kind='invitation' and deliver_after>now()`, [workspace,requestId])
}
