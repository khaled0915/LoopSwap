import type { PoolClient } from 'pg'
import type { QuickHelpAvailability, QuickHelpPastSession, QuickHelpRequestView, QuickHelpSession,
  QuickHelpSnapshot } from '../src/lib/quickHelpContract.js'
import { quickHelpSummary } from '../src/lib/quickHelpContract.js'
import { findActor, recordRequest, type Workspace } from './exchangeAccess.js'
import { ApiError } from './exchangeInput.js'
import { quickHelpCommand } from '../src/lib/quickHelpInput.js'
import { addQuickHelpEvent, cancelQuickHelpRequest, writeQuickHelpSession } from './quickHelpSession.js'
import type { AiKeys } from './aiCompletion.js'
import { analyzeOpenRequests } from './aiHelperMatch.js'
import { enforceLimit } from './limits.js'
import { acceptInvitation, closeInvitations, declineInvitation, inviteHelpers, neverInvited, requesterInvitations,
  resumeQueue, viewerActiveInvitation, viewerInvitation, viewerWindowOpen } from './quickHelpInvitations.js'
import { closeOffers, communityVisible, liveQueue, notifyOffer, notifyOfferAccepted, offerError } from './quickHelpOffers.js'

type WithDates<T> = Omit<T, 'availableFrom' | 'availableUntil'> & { availableFrom: Date; availableUntil: Date }
type RequestForClaim = { requesterId: string; hasTime: boolean; eligible: boolean; cancelled: boolean; relayedBefore: boolean;
  windowOpen: boolean; claimed: boolean; liveQueue: boolean; candidateExists: boolean;
  compensation: 'free' | 'paid' | 'either'; maxBudgetBdt: number | null; topic: string; meetingMode: 'online' | 'campus';
  availableFrom: Date; availableUntil: Date; durationMins: number }
type RequestRow = Omit<QuickHelpRequestView, 'session' | 'pastSessions'>
type SessionRow = QuickHelpPastSession & { helpRequestId: string; archived: boolean }

export const quickHelpHasTime = 'q.available_until >= greatest(q.available_from, now()) + make_interval(mins => q.duration_mins)'
const overlapsAvailability = `least(h.available_until,q.available_until) >=
  greatest(h.available_from,q.available_from,now()) + make_interval(mins => q.duration_mins)`
const previousRelay = (helperId: 'h.helper_id' | '$2') => `exists (select 1 from loopswap.quick_help_claims previous
  where previous.workspace_id=q.workspace_id and previous.help_request_id=q.id
    and previous.helper_id=${helperId} and previous.status='relayed')`
const newHelper = 'not ' + previousRelay('h.helper_id')
const compensationFit = `(case q.compensation when 'free' then h.help_mode in ('volunteer','both')
  when 'paid' then h.help_mode in ('paid','both') else true end)`
const hardFit = `h.meeting_mode=q.meeting_mode and ${overlapsAvailability} and ${compensationFit}`
const capabilityRows = `from loopswap.quick_help_capabilities h
  where h.workspace_id=q.workspace_id and h.helper_id=$2 and not h.paused and ${hardFit} and ${newHelper}`
const aiVerdict = `coalesce((q.ai_analysis #>> array['verdicts',$2::text,'relevant'])::boolean,false)`
const candidateVerdict = `coalesce((q.ai_analysis #>> array['verdicts',h.helper_id::text,'relevant'])::boolean,false)`
const canHelp = `(exists (select 1 ${capabilityRows} and h.topic=q.topic)
  or (exists (select 1 ${capabilityRows}) and ${aiVerdict}))`
export const quickHelpCandidateFit = `h.workspace_id=q.workspace_id and h.helper_id<>q.requester_id
  and not h.paused and h.meeting_mode=q.meeting_mode and ${overlapsAvailability} and ${newHelper} and ${compensationFit}
  and (h.topic=q.topic or ${candidateVerdict})`
// There is no open pool: a request is only ever visible to its requester, the helper
// whose invitation is currently active, and students already involved in its sessions.
const canClaim = `q.cancelled_at is null and q.requester_id<>$2 and ${quickHelpHasTime}
  and ${viewerActiveInvitation} and ${canHelp}`
// The fallback route: with no live queue and no invitable registered candidates left, the
// request is open to the community. Declined helpers drop out of the candidate set, so a
// fully declined queue falls back on its own.
const candidateExists = `exists (select 1 from loopswap.quick_help_capabilities h where ${quickHelpCandidateFit} and ${neverInvited})`
const community = communityVisible(candidateExists, quickHelpHasTime)
const viewerOffered = `exists (select 1 from loopswap.quick_help_offers o
  where o.workspace_id=q.workspace_id and o.help_request_id=q.id and o.student_id=$2)`
const viewerAnsweredInvitation = `exists (select 1 from loopswap.quick_help_invitations i
  where i.workspace_id=q.workspace_id and i.help_request_id=q.id and i.helper_id=$2 and i.status in ('declined','accepted'))`
const canOffer = `${community} and q.requester_id<>$2 and not ${viewerOffered}
  and not ${viewerAnsweredInvitation} and not ${previousRelay('$2')}`

function formatDates<Row extends { availableFrom: Date; availableUntil: Date }>(row: Row) {
  return { ...row, availableFrom: row.availableFrom.toISOString(), availableUntil: row.availableUntil.toISOString() }
}

async function requireProfile(db: PoolClient, userId: string) {
  const actor = await findActor(db,userId)
  if (!actor) throw new ApiError(403,'Set your display name first.')
  return actor
}

async function readSessions(db: PoolClient, workspace: Workspace, userId: string) {
  const { rows } = await db.query<SessionRow>(`
    select s.help_request_id "helpRequestId", s.claim_id "claimId", hp.display_name "helperName",
      hd.details->>'program' "helperProgram", hd.details->>'faculty' "helperFaculty", hd.details->>'university' "helperUniversity",
      c.status in ('relayed','cancelled') archived,
      jsonb_build_object('status',s.status,'meetup',s.meetup,
        'sharedWindow',(
          select jsonb_build_object('availableFrom',greatest(q.available_from,h.available_from),
            'availableUntil',least(q.available_until,h.available_until))
          from loopswap.quick_help_capabilities h
          where c.status='accepted' and s.status<>'resolved' and h.workspace_id=q.workspace_id
            and h.helper_id=c.helper_id and h.meeting_mode=q.meeting_mode and ${overlapsAvailability}
          order by (h.topic=q.topic) desc limit 1
        ),
        'messages',coalesce((
          select jsonb_agg(jsonb_build_object('id',m.id,'userId',m.sender_id,'text',m.body,'sentAt',m.sent_at) order by m.sent_at,m.id)
          from loopswap.quick_help_messages m
          where m.workspace_id=s.workspace_id and m.help_request_id=s.help_request_id and m.claim_id=s.claim_id
        ),'[]'::jsonb),
        'history',coalesce((
          select jsonb_agg(jsonb_build_object('id',e.id,'type',e.event_type,'at',e.created_at,'note',e.handoff_note)
            order by e.created_at,e.id)
          from loopswap.quick_help_events e
          where e.workspace_id=s.workspace_id and e.help_request_id=s.help_request_id and e.claim_id=s.claim_id
        ),'[]'::jsonb)
      ) session
    from loopswap.quick_help_sessions s
    join loopswap.quick_help_claims c on c.workspace_id=s.workspace_id and c.help_request_id=s.help_request_id and c.id=s.claim_id
    join loopswap.quick_help_requests q on q.workspace_id=s.workspace_id and q.id=s.help_request_id
    join loopswap.profiles hp on hp.workspace_id=c.workspace_id and hp.user_id=c.helper_id
    left join loopswap.student_profile_details hd on hd.workspace_id=c.workspace_id and hd.user_id=c.helper_id
    where s.workspace_id=$1 and $2 in (c.requester_id,c.helper_id)
    order by c.claimed_at desc,c.id`, [workspace,userId])
  const sessions = new Map<string, { session: QuickHelpSession | null; pastSessions: QuickHelpPastSession[] }>()
  for (const { helpRequestId, archived, ...record } of rows) {
    const entry = sessions.get(helpRequestId) ?? { session: null, pastSessions: [] }
    if (archived) entry.pastSessions.push(record)
    else entry.session = record.session
    sessions.set(helpRequestId,entry)
  }
  return sessions
}

export async function readQuickHelp(db: PoolClient, userId: string): Promise<QuickHelpSnapshot> {
  const { workspace } = await requireProfile(db,userId)
  const sessions = await readSessions(db,workspace,userId)
  const { rows: requests } = await db.query<WithDates<RequestRow>>(`
    select q.id, q.requester_id "requesterId", p.display_name "requesterName",
      rd.details->>'program' "requesterProgram", rd.details->>'faculty' "requesterFaculty",
      rd.details->>'university' "requesterUniversity",
      q.title, q.topic, q.course_code "courseCode", q.urgency, q.duration_mins "durationMins",
      q.meeting_mode "meetingMode", q.available_from "availableFrom", q.available_until "availableUntil",
      q.compensation, q.max_budget_bdt "maxBudgetBdt",
      case when q.requester_id=$2 or (c.helper_id=$2 and c.status='accepted') then q.description end description,
      case when q.cancelled_at is not null then 'cancelled' when s.status='resolved' then 'resolved'
        when c.status='accepted' then 'accepted' when not (${quickHelpHasTime}) then 'expired'
        when c.status='pending' then 'claimed' else 'open' end status,
      (${canClaim}) "canClaim", (relay.handoff_note is not null) relayed,
      case when q.requester_id=$2 or (c.helper_id=$2 and c.status='accepted') then relay.handoff_note end "handoffNote",
      case when c.id is not null and $2 in (c.requester_id,c.helper_id) then jsonb_build_object(
        'id', c.id, 'helperId', c.helper_id, 'helperName', helper.display_name, 'status', c.status,
        'helperProgram', cd.details->>'program', 'helperFaculty', cd.details->>'faculty',
        'helperUniversity', cd.details->>'university',
        'proposedFeeBdt', c.proposed_fee_bdt, 'agreedFeeBdt', c.agreed_fee_bdt, 'feeAgreedAt', c.fee_agreed_at,
        'feeRevisionBdt', c.fee_revision_bdt, 'feeRevisionBy', c.fee_revision_by
      ) end claim,
      case when q.requester_id=$2 and q.cancelled_at is null and c.id is null and ${quickHelpHasTime} then coalesce((
        select jsonb_agg(jsonb_build_object('id', ranked.id, 'name', ranked.name, 'program', ranked.program,
            'faculty', ranked.faculty, 'university', ranked.university, 'reasons', ranked.reasons, 'helpMode', ranked.help_mode,
            'defaultRateBdt', ranked.default_rate_bdt, 'semantic', not ranked.exact,
            'explanation', q.ai_analysis #>> array['verdicts',ranked.id::text,'explanation'],
            'tier', case when ranked.exact then 'best' else 'related' end)
          order by ranked.exact desc,ranked.same_course desc,ranked.time_overlap desc,ranked.name,ranked.id)
        from (
          select distinct on (h.helper_id) h.helper_id id, hp.display_name name, hd.details->>'program' program,
            hd.details->>'faculty' faculty, hd.details->>'university' university, h.help_mode, h.default_rate_bdt, (h.topic=q.topic) exact,
            coalesce(h.course_code=q.course_code,false) same_course,
            least(h.available_until,q.available_until)-greatest(h.available_from,q.available_from,now()) time_overlap,
            array_remove(array[case when h.topic=q.topic then 'Declared topic match' end,'Availability fits the session',
              case when q.meeting_mode='online' then 'Available online' else 'Available on campus' end,
              case when h.course_code=q.course_code then 'Same course' end],null) reasons
          from loopswap.quick_help_capabilities h
          join loopswap.profiles hp on hp.workspace_id=h.workspace_id and hp.user_id=h.helper_id
          left join loopswap.student_profile_details hd on hd.workspace_id=h.workspace_id and hd.user_id=h.helper_id
          where ${quickHelpCandidateFit} and ${neverInvited}
          order by h.helper_id, (h.topic=q.topic) desc, same_course desc, time_overlap desc
        ) ranked
      ),'[]'::jsonb) else '[]'::jsonb end recommendations,
      case when q.requester_id=$2 then ${requesterInvitations} else '[]'::jsonb end invitations,
      ${viewerInvitation} invitation,
      case when q.requester_id=$2 then coalesce((
        select jsonb_agg(jsonb_build_object('studentId',o.student_id,'studentName',op.display_name,
          'studentProgram',od.details->>'program','studentFaculty',od.details->>'faculty',
          'studentUniversity',od.details->>'university',
          'studentSkills',coalesce((select jsonb_agg(value) from jsonb_array_elements_text(od.details->'teachSkills') value),'[]'::jsonb),
          'proposedFeeBdt',o.proposed_fee_bdt,'status',o.status,'createdAt',o.created_at) order by o.created_at,o.student_id)
        from loopswap.quick_help_offers o
        join loopswap.profiles op on op.workspace_id=o.workspace_id and op.user_id=o.student_id
        left join loopswap.student_profile_details od on od.workspace_id=o.workspace_id and od.user_id=o.student_id
        where o.workspace_id=q.workspace_id and o.help_request_id=q.id),'[]'::jsonb) end offers,
      (select jsonb_build_object('proposedFeeBdt',o.proposed_fee_bdt,'status',o.status)
        from loopswap.quick_help_offers o
        where o.workspace_id=q.workspace_id and o.help_request_id=q.id and o.student_id=$2) "myOffer",
      (${canOffer}) "canOffer"
    from loopswap.quick_help_requests q
    join loopswap.profiles p on p.workspace_id=q.workspace_id and p.user_id=q.requester_id
    left join loopswap.student_profile_details rd on rd.workspace_id=q.workspace_id and rd.user_id=q.requester_id
    left join loopswap.quick_help_claims c on c.workspace_id=q.workspace_id and c.help_request_id=q.id
      and c.status in ('pending','accepted')
    left join loopswap.profiles helper on helper.workspace_id=c.workspace_id and helper.user_id=c.helper_id
    left join loopswap.student_profile_details cd on cd.workspace_id=c.workspace_id and cd.user_id=c.helper_id
    left join loopswap.quick_help_sessions s on s.workspace_id=c.workspace_id and s.help_request_id=c.help_request_id
      and s.claim_id=c.id
    left join lateral (
      select e.handoff_note from loopswap.quick_help_events e
      where e.workspace_id=q.workspace_id and e.help_request_id=q.id and e.event_type='relayed'
      order by e.created_at desc,e.id desc limit 1
    ) relay on true
    where q.workspace_id=$1 and (
      q.requester_id=$2 or c.helper_id=$2 or q.id=any($3::uuid[]) or (${viewerActiveInvitation})
      or (${community} and q.requester_id<>$2) or ${viewerOffered}
    )
    order by q.created_at desc,q.id`, [workspace,userId,[...sessions.keys()]])
  const { rows: availability } = await db.query<WithDates<QuickHelpAvailability>>(`
    select topic, course_code "courseCode", meeting_mode "meetingMode",
      available_from "availableFrom", available_until "availableUntil",
      help_mode "helpMode", default_rate_bdt "defaultRateBdt", description, paused
    from loopswap.quick_help_capabilities
    where workspace_id=$1 and helper_id=$2 and available_until>now()
    order by topic,meeting_mode`, [workspace,userId])
  const { rows: notificationRows } = await db.query<{ id: string; helpRequestId: string;
    kind: 'invitation' | 'accepted' | 'declined'; title: string; body: string; createdAt: Date; read: boolean }>(`
    select n.id, n.help_request_id "helpRequestId", n.kind, n.title, n.body, n.created_at "createdAt",
      n.read_at is not null read
    from loopswap.quick_help_notifications n
    where n.workspace_id=$1 and n.user_id=$2 and n.deliver_after<=now()
    order by n.created_at desc, n.id limit 20`, [workspace,userId])
  const views = requests.map(formatDates)
  return { workspace, requests: views.filter(row => row.requesterId === userId || row.claim || row.canClaim ||
    row.invitation?.status === 'pending' || sessions.has(row.id))
    .map(row => ({ ...row, ...(sessions.get(row.id) ?? { session: null, pastSessions: [] }) })),
    discovery: views.filter(row => row.requesterId !== userId && row.status === 'open').map(quickHelpSummary),
    availability: availability.map(formatDates),
    notifications: notificationRows.map(row => ({ ...row, createdAt: row.createdAt.toISOString() })) }
}

export async function writeQuickHelp(db: PoolClient, userId: string, requestId: string, input: unknown,
  newAccount: boolean, keys?: AiKeys) {
  const { workspace } = await requireProfile(db,userId)
  const command = quickHelpCommand(input)
  if (!await recordRequest(db,userId,requestId,{ quickHelp: command })) return
  if (command.type === 'createRequest') await enforceLimit(db,workspace,userId,'helpRequest',newAccount)
  if (command.type === 'offerHelp') await enforceLimit(db,workspace,userId,'helpOffer',newAccount)
  if (command.type === 'sendMessage') await enforceLimit(db,workspace,userId,'chatMessage',newAccount)

  if (command.type === 'setAvailability') {
    const { topic, courseCode, meetingMode, availableFrom, availableUntil, helpMode, defaultRateBdt, description, paused } = command.availability
    const { rowCount } = await db.query(`
      insert into loopswap.quick_help_capabilities(workspace_id,helper_id,topic,course_code,meeting_mode,available_from,available_until,help_mode,default_rate_bdt,description,paused)
      select $1,$2,$3,$4,$5,$6,$7::timestamptz,$8,$9,$10,$11 where $7::timestamptz>now()
      on conflict(workspace_id,helper_id,topic,meeting_mode) do update set
        course_code=excluded.course_code,available_from=excluded.available_from,available_until=excluded.available_until,
        help_mode=excluded.help_mode,default_rate_bdt=excluded.default_rate_bdt,description=excluded.description,paused=excluded.paused`,
    [workspace,userId,topic,courseCode,meetingMode,availableFrom,availableUntil,helpMode,defaultRateBdt,description ?? null,paused ?? false])
    if (!rowCount) throw new ApiError(400,'Choose a future end time.')
    return analyzeOpenRequests(db,workspace,keys)
  }

  if (command.type === 'readNotifications') {
    await db.query(`
      update loopswap.quick_help_notifications set read_at=now()
      where workspace_id=$1 and user_id=$2 and read_at is null and deliver_after<=now()`, [workspace,userId])
    return
  }

  const { helpRequestId } = command
  if (command.type === 'createRequest') {
    const { title, description, topic, courseCode, urgency, durationMins, meetingMode, availableFrom, availableUntil,
      compensation, maxBudgetBdt } = command.request
    const { rowCount } = await db.query(`
      insert into loopswap.quick_help_requests(workspace_id,id,requester_id,title,description,topic,course_code,
        urgency,duration_mins,meeting_mode,available_from,available_until,compensation,max_budget_bdt)
      select $1,$2,$3,$4,$5,$6,$7,$8,$9::integer,$10,$11::timestamptz,$12::timestamptz,$13,$14
      where $12::timestamptz >= greatest($11::timestamptz,now()) + make_interval(mins => $9::integer)
      on conflict(workspace_id,id) do nothing`,
    [workspace,helpRequestId,userId,title,description,topic,courseCode,urgency,durationMins,meetingMode,availableFrom,
      availableUntil,compensation,maxBudgetBdt])
    if (!rowCount) throw new ApiError(409,'Use a new request ID and an availability window with enough time remaining.')
    await addQuickHelpEvent(db,workspace,helpRequestId,userId,'created')
    return analyzeOpenRequests(db,workspace,keys)
  }

  if (command.type === 'proposeMeetup' || command.type === 'confirmMeetup') {
    // Acquire the shared calendar lock before the per-request lock.
    await db.query('select id from loopswap.workspaces where id=$1 for update',[workspace])
  }
  const { rows: [request] } = await db.query<RequestForClaim>(`
    select q.requester_id "requesterId", q.cancelled_at is not null cancelled,
      q.compensation, q.max_budget_bdt "maxBudgetBdt", q.topic, q.meeting_mode "meetingMode",
      q.available_from "availableFrom", q.available_until "availableUntil", q.duration_mins "durationMins",
      ${quickHelpHasTime} as "hasTime", ${canHelp} as eligible, ${previousRelay('$2')} "relayedBefore",
      ${viewerWindowOpen} "windowOpen", ${liveQueue} "liveQueue", (${candidateExists}) "candidateExists",
      exists (select 1 from loopswap.quick_help_claims active where active.workspace_id=q.workspace_id
        and active.help_request_id=q.id and active.status in ('pending','accepted')) claimed
    from loopswap.quick_help_requests q where q.workspace_id=$1 and q.id=$3 for update`, [workspace,userId,helpRequestId])
  if (!request) throw new ApiError(404,'Help request was not found.')

  if (command.type === 'cancelRequest') {
    if (request.requesterId !== userId) throw new ApiError(404,'Help request was not found.')
    await cancelQuickHelpRequest(db,workspace,helpRequestId,userId)
    await closeOffers(db,workspace,helpRequestId)
    return closeInvitations(db,workspace,helpRequestId)
  }
  if (request.cancelled) throw new ApiError(404,'Help request was not found.')

  switch (command.type) {
    case 'proposeMeetup':
    case 'confirmMeetup':
    case 'sendMessage':
    case 'startSession':
    case 'markHelpProvided':
    case 'confirmResolved':
    case 'requestMoreHelp':
    case 'relayHelp':
    case 'proposeFeeRevision':
    case 'confirmFeeRevision':
    case 'declineFeeRevision':
      return writeQuickHelpSession(db,workspace,userId,command)
  }

  if (command.type === 'declineInvitation') return declineInvitation(db,workspace,helpRequestId,userId)
  if (command.type === 'inviteHelpers') {
    if (request.requesterId !== userId) throw new ApiError(404,'Help request was not found.')
    if (!request.hasTime) throw new ApiError(409,'This request has expired.')
    if (request.claimed) throw new ApiError(409,'Answer the current helper before inviting others.')
    return inviteHelpers(db,workspace,helpRequestId,command.helperIds,command.responseMins,quickHelpCandidateFit)
  }

  if (command.type === 'offerHelp') {
    // Community offers are a separate workflow from invitations: any student may offer on a
    // request that fell back to open visibility, even without registered availability.
    if (request.requesterId === userId) throw new ApiError(403,'You cannot offer help on your own request.')
    if (!request.hasTime) throw new ApiError(409,'This request has expired.')
    if (request.claimed) throw new ApiError(409,'This request already has a helper.')
    if (request.relayedBefore) throw new ApiError(403,'Another helper needs to continue this request.')
    if (request.liveQueue || request.candidateExists) {
      throw new ApiError(409,'This request is being handled through registered-helper invitations.')
    }
    const { rows: [answered] } = await db.query<{ status: string }>(`
      select status from loopswap.quick_help_invitations
      where workspace_id=$1 and help_request_id=$2 and helper_id=$3 and status in ('declined','accepted')`,
    [workspace,helpRequestId,userId])
    if (answered) throw new ApiError(403,'You already answered an invitation for this request.')
    const fee = command.proposedFeeBdt
    if (request.compensation === 'free' && fee !== null) {
      throw new ApiError(400,'This request is for free help. Do not propose a fee.')
    }
    if (request.compensation === 'paid' && fee === null) {
      throw new ApiError(400,'Propose your session fee in BDT for this paid request.')
    }
    if (fee !== null && request.maxBudgetBdt !== null && fee > request.maxBudgetBdt) {
      throw new ApiError(400,'Your proposed fee is above the requester\'s maximum budget.')
    }
    const { rowCount } = await db.query(`
      insert into loopswap.quick_help_offers(workspace_id,help_request_id,student_id,proposed_fee_bdt)
      values ($1,$2,$3,$4) on conflict do nothing`, [workspace,helpRequestId,userId,fee])
    if (!rowCount) throw offerError()
    await notifyOffer(db,workspace,helpRequestId,userId)
    return
  }

  if (command.type === 'acceptOffer' || command.type === 'rejectOffer') {
    if (request.requesterId !== userId) throw new ApiError(404,'Help request was not found.')
    if (command.type === 'rejectOffer') {
      const { rowCount } = await db.query(`
        update loopswap.quick_help_offers set status='rejected', responded_at=clock_timestamp()
        where workspace_id=$1 and help_request_id=$2 and student_id=$3 and status='pending'`,
      [workspace,helpRequestId,command.studentId])
      if (!rowCount) throw new ApiError(409,'This offer is no longer pending.')
      return
    }
    if (!request.hasTime) throw new ApiError(409,'This request has expired.')
    if (request.claimed) throw new ApiError(409,'This request already has a helper.')
    const { rows: [offer], rowCount } = await db.query<{ proposedFeeBdt: number | null }>(`
      update loopswap.quick_help_offers set status='accepted', responded_at=clock_timestamp()
      where workspace_id=$1 and help_request_id=$2 and student_id=$3 and status='pending'
      returning proposed_fee_bdt "proposedFeeBdt"`, [workspace,helpRequestId,command.studentId])
    if (!rowCount || !offer) throw new ApiError(409,'This offer is no longer pending.')
    // Accepting an offer assigns the helper in one step: accepted claim, session, closed
    // invitations, and every other pending offer cancelled — mirroring the claim path.
    const { rows: [claim] } = await db.query<{ id: string }>(`
      insert into loopswap.quick_help_claims(workspace_id,help_request_id,requester_id,helper_id,status,
        proposed_fee_bdt,agreed_fee_bdt,fee_agreed_at)
      values ($1,$2,$3,$4,'accepted',$5::integer,$5::integer,case when $5::integer is not null then clock_timestamp() end)
      returning id`, [workspace,helpRequestId,userId,command.studentId,offer.proposedFeeBdt])
    await db.query(`
      insert into loopswap.quick_help_sessions(workspace_id,help_request_id,claim_id) values ($1,$2,$3)`,
    [workspace,helpRequestId,claim.id])
    await addQuickHelpEvent(db,workspace,helpRequestId,command.studentId,'claimed',claim.id)
    await addQuickHelpEvent(db,workspace,helpRequestId,userId,'accepted',claim.id)
    await closeInvitations(db,workspace,helpRequestId)
    await closeOffers(db,workspace,helpRequestId,command.studentId)
    await notifyOfferAccepted(db,workspace,helpRequestId,command.studentId)
    return
  }

  if (command.type === 'claimRequest') {
    if (request.requesterId === userId) throw new ApiError(403,'You cannot claim your own request.')
    if (!request.hasTime) throw new ApiError(409,'This request has expired.')
    if (request.relayedBefore) throw new ApiError(403,'Another helper needs to continue this request.')
    if (request.claimed) throw new ApiError(409,'This request already has an active claim.')
    if (!request.windowOpen) throw new ApiError(403,'You can only answer while your invitation is active.')
    if (!request.eligible) throw new ApiError(403,'Your skills, meeting mode, and availability must match.')
    const { rows: offerings } = await db.query<{ helpMode: 'volunteer' | 'paid' | 'both' }>(`
      select distinct h.help_mode "helpMode" from loopswap.quick_help_capabilities h
      where h.workspace_id=$1 and h.helper_id=$2 and h.meeting_mode=$3
        and least(h.available_until,$5::timestamptz) >= greatest(h.available_from,$4::timestamptz,now()) + make_interval(mins => $6)
        and (case $7 when 'free' then h.help_mode in ('volunteer','both') when 'paid' then h.help_mode in ('paid','both') else true end)
      limit 2`,
    [workspace,userId,request.meetingMode,request.availableFrom,request.availableUntil,request.durationMins,request.compensation])
    const modes = new Set(offerings.map(row => row.helpMode))
    const fee = command.proposedFeeBdt
    const canVolunteer = modes.has('volunteer') || modes.has('both')
    const canCharge = modes.has('paid') || modes.has('both')
    if (request.compensation === 'free' && fee !== null) {
      throw new ApiError(400,'This request is for free help. Do not propose a fee.')
    }
    if (request.compensation === 'paid' && fee === null) {
      throw new ApiError(400,'Propose your session fee in BDT for this paid request.')
    }
    if (request.compensation === 'either') {
      if (fee !== null && !canCharge) throw new ApiError(400,'You declared volunteer help. Do not propose a fee.')
      if (fee === null && !canVolunteer) throw new ApiError(400,'Propose your session fee in BDT for this paid arrangement.')
    }
    if (fee !== null && request.maxBudgetBdt !== null && fee > request.maxBudgetBdt) {
      throw new ApiError(400,'Your proposed fee is above the requester\'s maximum budget.')
    }
    const { rows: [claim] } = await db.query<{ id: string }>(`
      insert into loopswap.quick_help_claims(workspace_id,help_request_id,requester_id,helper_id,status,proposed_fee_bdt)
      values ($1,$2,$3,$4,'pending',$5)
      on conflict(workspace_id,help_request_id) where status in ('pending','accepted') do nothing returning id`,
    [workspace,helpRequestId,request.requesterId,userId,fee])
    if (!claim) throw new ApiError(409,'This request already has an active claim.')
    await addQuickHelpEvent(db,workspace,helpRequestId,userId,'claimed',claim.id)
    return acceptInvitation(db,workspace,helpRequestId,userId)
  }

  if (request.requesterId !== userId) throw new ApiError(404,'Help request was not found.')
  const status = command.type === 'acceptClaim' ? 'accepted' : 'declined'
  if (status === 'accepted' && !request.hasTime) throw new ApiError(409,'This request has expired.')
  const { rows: [answered], rowCount } = await db.query<{ claimed_at: Date }>(`
    update loopswap.quick_help_claims set status=$4,
      agreed_fee_bdt=case when $4='accepted' then proposed_fee_bdt end,
      fee_agreed_at=case when $4='accepted' and proposed_fee_bdt is not null then clock_timestamp() end
    where workspace_id=$1 and help_request_id=$2 and id=$3 and status='pending'
    returning claimed_at`,
  [workspace,helpRequestId,command.claimId,status])
  if (!rowCount) throw new ApiError(409,'This claim is no longer pending.')
  if (status === 'accepted') {
    await db.query(`
      insert into loopswap.quick_help_sessions(workspace_id,help_request_id,claim_id) values ($1,$2,$3)`,
    [workspace,helpRequestId,command.claimId])
    await closeInvitations(db,workspace,helpRequestId)
  } else {
    // Passing on this helper hands the request to the next one in the queue.
    await resumeQueue(db,workspace,helpRequestId,answered.claimed_at.toISOString())
  }
  await addQuickHelpEvent(db,workspace,helpRequestId,userId,status,command.claimId)
}
