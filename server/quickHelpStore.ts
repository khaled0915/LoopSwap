import type { PoolClient } from 'pg'
import type { QuickHelpAvailability, QuickHelpPastSession, QuickHelpRequestView, QuickHelpSession,
  QuickHelpSnapshot } from '../src/lib/quickHelpContract.js'
import { quickHelpSummary } from '../src/lib/quickHelpContract.js'
import { findActor, recordRequest, type Workspace } from './exchangeAccess.js'
import { ApiError } from './exchangeInput.js'
import { quickHelpCommand } from '../src/lib/quickHelpInput.js'
import { addQuickHelpEvent, cancelQuickHelpRequest, writeQuickHelpSession } from './quickHelpSession.js'

type WithDates<T> = Omit<T, 'availableFrom' | 'availableUntil'> & { availableFrom: Date; availableUntil: Date }
type RequestForClaim = { requesterId: string; hasTime: boolean; eligible: boolean; cancelled: boolean; relayedBefore: boolean }
type RequestRow = Omit<QuickHelpRequestView, 'session' | 'pastSessions'>
type SessionRow = QuickHelpPastSession & { helpRequestId: string; archived: boolean }

const hasTime = 'q.available_until >= greatest(q.available_from, now()) + make_interval(mins => q.duration_mins)'
const overlapsAvailability = `least(h.available_until,q.available_until) >=
  greatest(h.available_from,q.available_from,now()) + make_interval(mins => q.duration_mins)`
const previousRelay = (helperId: 'h.helper_id' | '$2') => `exists (select 1 from loopswap.quick_help_claims previous
  where previous.workspace_id=q.workspace_id and previous.help_request_id=q.id
    and previous.helper_id=${helperId} and previous.status='relayed')`
const newHelper = 'not ' + previousRelay('h.helper_id')
const canHelp = `exists (
  select 1 from loopswap.quick_help_capabilities h
  where h.workspace_id=q.workspace_id and h.helper_id=$2
    and h.topic=q.topic and h.meeting_mode=q.meeting_mode
    and ${overlapsAvailability} and ${newHelper}
)`
const openToOthers = `q.cancelled_at is null and c.id is null and q.requester_id<>$2 and ${hasTime}`
const canClaim = `${openToOthers} and ${canHelp}`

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
      hd.details->>'program' "helperProgram", hd.details->>'faculty' "helperFaculty",
      c.status in ('relayed','cancelled') archived,
      jsonb_build_object('status',s.status,'meetup',s.meetup,
        'sharedWindow',(
          select jsonb_build_object('availableFrom',greatest(q.available_from,h.available_from),
            'availableUntil',least(q.available_until,h.available_until))
          from loopswap.quick_help_capabilities h
          where c.status='accepted' and s.status<>'resolved' and h.workspace_id=q.workspace_id
            and h.helper_id=c.helper_id and h.topic=q.topic and h.meeting_mode=q.meeting_mode and ${overlapsAvailability}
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
      q.title, q.topic, q.course_code "courseCode", q.urgency, q.duration_mins "durationMins",
      q.meeting_mode "meetingMode", q.available_from "availableFrom", q.available_until "availableUntil",
      case when q.requester_id=$2 or (c.helper_id=$2 and c.status='accepted') then q.description end description,
      case when q.cancelled_at is not null then 'cancelled' when s.status='resolved' then 'resolved'
        when c.status='accepted' then 'accepted' when not (${hasTime}) then 'expired'
        when c.status='pending' then 'claimed' else 'open' end status,
      (${canClaim}) "canClaim", (relay.handoff_note is not null) relayed,
      case when q.requester_id=$2 or (c.helper_id=$2 and c.status='accepted') then relay.handoff_note end "handoffNote",
      case when c.id is not null and $2 in (c.requester_id,c.helper_id) then jsonb_build_object(
        'id', c.id, 'helperId', c.helper_id, 'helperName', helper.display_name, 'status', c.status,
        'helperProgram', cd.details->>'program', 'helperFaculty', cd.details->>'faculty'
      ) end claim,
      case when q.requester_id=$2 and q.cancelled_at is null and c.id is null and ${hasTime} then coalesce((
        select jsonb_agg(jsonb_build_object('id', ranked.id, 'name', ranked.name, 'program', ranked.program,
            'faculty', ranked.faculty, 'reasons', ranked.reasons)
          order by ranked.same_course desc,ranked.time_overlap desc,ranked.name,ranked.id)
        from (
          select h.helper_id id, hp.display_name name, hd.details->>'program' program, hd.details->>'faculty' faculty,
            coalesce(h.course_code=q.course_code,false) same_course,
            least(h.available_until,q.available_until)-greatest(h.available_from,q.available_from,now()) time_overlap,
            array_remove(array['Declared topic match','Availability fits the session',
              case when q.meeting_mode='online' then 'Available online' else 'Available on campus' end,
              case when h.course_code=q.course_code then 'Same course' end],null) reasons
          from loopswap.quick_help_capabilities h
          join loopswap.profiles hp on hp.workspace_id=h.workspace_id and hp.user_id=h.helper_id
          left join loopswap.student_profile_details hd on hd.workspace_id=h.workspace_id and hd.user_id=h.helper_id
          where h.workspace_id=q.workspace_id and h.helper_id<>q.requester_id
            and h.topic=q.topic and h.meeting_mode=q.meeting_mode and ${overlapsAvailability} and ${newHelper}
          order by same_course desc,time_overlap desc,name,id limit 5
        ) ranked
      ),'[]'::jsonb) else '[]'::jsonb end recommendations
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
      q.requester_id=$2 or c.helper_id=$2 or q.id=any($3::uuid[]) or (${openToOthers})
    )
    order by q.created_at desc,q.id`, [workspace,userId,[...sessions.keys()]])
  const { rows: availability } = await db.query<WithDates<QuickHelpAvailability>>(`
    select topic, course_code "courseCode", meeting_mode "meetingMode",
      available_from "availableFrom", available_until "availableUntil"
    from loopswap.quick_help_capabilities
    where workspace_id=$1 and helper_id=$2 and available_until>now()
    order by topic,meeting_mode`, [workspace,userId])
  const views = requests.map(formatDates)
  return { workspace, requests: views.filter(row => row.requesterId === userId || row.claim || row.canClaim || sessions.has(row.id))
    .map(row => ({ ...row, ...(sessions.get(row.id) ?? { session: null, pastSessions: [] }) })),
    discovery: views.filter(row => row.requesterId !== userId && row.status === 'open').map(quickHelpSummary),
    availability: availability.map(formatDates) }
}

export async function writeQuickHelp(db: PoolClient, userId: string, requestId: string, input: unknown) {
  const { workspace } = await requireProfile(db,userId)
  const command = quickHelpCommand(input)
  if (!await recordRequest(db,userId,requestId,{ quickHelp: command })) return

  if (command.type === 'setAvailability') {
    const { topic, courseCode, meetingMode, availableFrom, availableUntil } = command.availability
    const { rowCount } = await db.query(`
      insert into loopswap.quick_help_capabilities(workspace_id,helper_id,topic,course_code,meeting_mode,available_from,available_until)
      select $1,$2,$3,$4,$5,$6,$7::timestamptz where $7::timestamptz>now()
      on conflict(workspace_id,helper_id,topic,meeting_mode) do update set
        course_code=excluded.course_code,available_from=excluded.available_from,available_until=excluded.available_until`,
    [workspace,userId,topic,courseCode,meetingMode,availableFrom,availableUntil])
    if (!rowCount) throw new ApiError(400,'Choose a future end time.')
    return
  }

  const { helpRequestId } = command
  if (command.type === 'createRequest') {
    const { title, description, topic, courseCode, urgency, durationMins, meetingMode, availableFrom, availableUntil } = command.request
    const { rowCount } = await db.query(`
      insert into loopswap.quick_help_requests(workspace_id,id,requester_id,title,description,topic,course_code,
        urgency,duration_mins,meeting_mode,available_from,available_until)
      select $1,$2,$3,$4,$5,$6,$7,$8,$9::integer,$10,$11::timestamptz,$12::timestamptz
      where $12::timestamptz >= greatest($11::timestamptz,now()) + make_interval(mins => $9::integer)
      on conflict(workspace_id,id) do nothing`,
    [workspace,helpRequestId,userId,title,description,topic,courseCode,urgency,durationMins,meetingMode,availableFrom,availableUntil])
    if (!rowCount) throw new ApiError(409,'Use a new request ID and an availability window with enough time remaining.')
    await addQuickHelpEvent(db,workspace,helpRequestId,userId,'created')
    return
  }

  if (command.type === 'proposeMeetup' || command.type === 'confirmMeetup') {
    // Acquire the shared calendar lock before the per-request lock.
    await db.query('select id from loopswap.workspaces where id=$1 for update',[workspace])
  }
  const { rows: [request] } = await db.query<RequestForClaim>(`
    select q.requester_id "requesterId", q.cancelled_at is not null cancelled,
      ${hasTime} as "hasTime", ${canHelp} as eligible, ${previousRelay('$2')} "relayedBefore"
    from loopswap.quick_help_requests q where q.workspace_id=$1 and q.id=$3 for update`, [workspace,userId,helpRequestId])
  if (!request) throw new ApiError(404,'Help request was not found.')

  if (command.type === 'cancelRequest') {
    if (request.requesterId !== userId) throw new ApiError(404,'Help request was not found.')
    return cancelQuickHelpRequest(db,workspace,helpRequestId,userId)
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
      return writeQuickHelpSession(db,workspace,userId,command)
  }

  if (command.type === 'claimRequest') {
    if (request.requesterId === userId) throw new ApiError(403,'You cannot claim your own request.')
    if (!request.hasTime) throw new ApiError(409,'This request has expired.')
    if (request.relayedBefore) throw new ApiError(403,'Another helper needs to continue this request.')
    if (!request.eligible) throw new ApiError(403,'Your topic, meeting mode, and availability must match.')
    const { rows: [claim] } = await db.query<{ id: string }>(`
      insert into loopswap.quick_help_claims(workspace_id,help_request_id,requester_id,helper_id,status)
      values ($1,$2,$3,$4,'pending')
      on conflict(workspace_id,help_request_id) where status in ('pending','accepted') do nothing returning id`,
    [workspace,helpRequestId,request.requesterId,userId])
    if (!claim) throw new ApiError(409,'This request already has an active claim.')
    await addQuickHelpEvent(db,workspace,helpRequestId,userId,'claimed',claim.id)
    return
  }

  if (request.requesterId !== userId) throw new ApiError(404,'Help request was not found.')
  const status = command.type === 'acceptClaim' ? 'accepted' : 'declined'
  if (status === 'accepted' && !request.hasTime) throw new ApiError(409,'This request has expired.')
  const { rowCount } = await db.query(`
    update loopswap.quick_help_claims set status=$4
    where workspace_id=$1 and help_request_id=$2 and id=$3 and status='pending'`,
  [workspace,helpRequestId,command.claimId,status])
  if (!rowCount) throw new ApiError(409,'This claim is no longer pending.')
  if (status === 'accepted') {
    await db.query(`
      insert into loopswap.quick_help_sessions(workspace_id,help_request_id,claim_id) values ($1,$2,$3)`,
    [workspace,helpRequestId,command.claimId])
  }
  await addQuickHelpEvent(db,workspace,helpRequestId,userId,status,command.claimId)
}
