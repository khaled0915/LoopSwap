import type { PoolClient } from 'pg'
import type { QuickHelpAvailability, QuickHelpRequestView, QuickHelpSnapshot } from '../src/lib/quickHelpContract.js'
import { findActor, recordRequest } from './exchangeAccess.js'
import { ApiError } from './exchangeInput.js'
import { quickHelpCommand } from './quickHelpInput.js'
import { addQuickHelpEvent, writeQuickHelpSession } from './quickHelpSession.js'

type WithDates<T> = Omit<T, 'availableFrom' | 'availableUntil'> & { availableFrom: Date; availableUntil: Date }
type RequestForClaim = { requesterId: string; hasTime: boolean; eligible: boolean }

const hasTime = 'q.available_until >= greatest(q.available_from, now()) + make_interval(mins => q.duration_mins)'
const overlapsAvailability = `least(h.available_until,q.available_until) >=
  greatest(h.available_from,q.available_from,now()) + make_interval(mins => q.duration_mins)`
const canHelp = `exists (
  select 1 from loopswap.quick_help_capabilities h
  where h.workspace_id=q.workspace_id and h.helper_id=$2
    and h.topic=q.topic and h.meeting_mode=q.meeting_mode
    and ${overlapsAvailability}
)`

function formatDates<Row extends { availableFrom: Date; availableUntil: Date }>(row: Row) {
  return { ...row, availableFrom: row.availableFrom.toISOString(), availableUntil: row.availableUntil.toISOString() }
}

async function requireProfile(db: PoolClient, userId: string) {
  const actor = await findActor(db,userId)
  if (!actor) throw new ApiError(403,'Set your display name first.')
  return actor
}

export async function readQuickHelp(db: PoolClient, userId: string): Promise<QuickHelpSnapshot> {
  const { workspace } = await requireProfile(db,userId)
  const { rows: requests } = await db.query<WithDates<QuickHelpRequestView>>(`
    select q.id, q.requester_id "requesterId", p.display_name "requesterName",
      q.title, q.topic, q.course_code "courseCode", q.urgency, q.duration_mins "durationMins",
      q.meeting_mode "meetingMode", q.available_from "availableFrom", q.available_until "availableUntil",
      case when q.requester_id=$2 or (c.helper_id=$2 and c.status='accepted') then q.description end description,
      case when s.status='resolved' then 'resolved' when c.status='accepted' then 'accepted' when not (${hasTime}) then 'expired'
        when c.status='pending' then 'claimed' else 'open' end status,
      case when c.id is not null then jsonb_build_object(
        'id', c.id, 'helperId', c.helper_id, 'helperName', helper.display_name, 'status', c.status
      ) end claim,
      case when s.claim_id is not null then jsonb_build_object('status',s.status,'meetup',s.meetup,
        'sharedWindow',(
          select jsonb_build_object('availableFrom',greatest(q.available_from,h.available_from),
            'availableUntil',least(q.available_until,h.available_until))
          from loopswap.quick_help_capabilities h
          where h.workspace_id=q.workspace_id and h.helper_id=c.helper_id
            and h.topic=q.topic and h.meeting_mode=q.meeting_mode and ${overlapsAvailability}
        ),
        'messages',coalesce((
          select jsonb_agg(jsonb_build_object('id',m.id,'userId',m.sender_id,'text',m.body,'sentAt',m.sent_at) order by m.sent_at,m.id)
          from loopswap.quick_help_messages m
          where m.workspace_id=s.workspace_id and m.help_request_id=s.help_request_id and m.claim_id=s.claim_id
        ),'[]'::jsonb),
        'history',coalesce((
          select jsonb_agg(jsonb_build_object('id',e.id,'type',e.event_type,'at',e.created_at) order by e.created_at,e.id)
          from loopswap.quick_help_events e
          where e.workspace_id=s.workspace_id and e.help_request_id=s.help_request_id and e.claim_id=s.claim_id
        ),'[]'::jsonb)
      ) end session,
      case when q.requester_id=$2 and c.id is null and ${hasTime} then coalesce((
        select jsonb_agg(jsonb_build_object('id', ranked.id, 'name', ranked.name, 'reasons', ranked.reasons)
          order by ranked.same_course desc,ranked.time_overlap desc,ranked.name,ranked.id)
        from (
          select h.helper_id id, hp.display_name name, coalesce(h.course_code=q.course_code,false) same_course,
            least(h.available_until,q.available_until)-greatest(h.available_from,q.available_from,now()) time_overlap,
            array_remove(array['Declared topic match','Availability fits the session',
              case when q.meeting_mode='online' then 'Available online' else 'Available on campus' end,
              case when h.course_code=q.course_code then 'Same course' end],null) reasons
          from loopswap.quick_help_capabilities h
          join loopswap.profiles hp on hp.workspace_id=h.workspace_id and hp.user_id=h.helper_id
          where h.workspace_id=q.workspace_id and h.helper_id<>q.requester_id
            and h.topic=q.topic and h.meeting_mode=q.meeting_mode and ${overlapsAvailability}
          order by same_course desc,time_overlap desc,name,id limit 5
        ) ranked
      ),'[]'::jsonb) else '[]'::jsonb end recommendations
    from loopswap.quick_help_requests q
    join loopswap.profiles p on p.workspace_id=q.workspace_id and p.user_id=q.requester_id
    left join loopswap.quick_help_claims c on c.workspace_id=q.workspace_id and c.help_request_id=q.id
      and c.status in ('pending','accepted')
    left join loopswap.profiles helper on helper.workspace_id=c.workspace_id and helper.user_id=c.helper_id
    left join loopswap.quick_help_sessions s on s.workspace_id=c.workspace_id and s.help_request_id=c.help_request_id
      and s.claim_id=c.id and c.status='accepted' and $2 in (c.requester_id,c.helper_id)
    where q.workspace_id=$1 and (
      q.requester_id=$2 or c.helper_id=$2 or (c.id is null and ${hasTime} and ${canHelp})
    )
    order by q.created_at desc,q.id`, [workspace,userId])
  const { rows: availability } = await db.query<WithDates<QuickHelpAvailability>>(`
    select topic, course_code "courseCode", meeting_mode "meetingMode",
      available_from "availableFrom", available_until "availableUntil"
    from loopswap.quick_help_capabilities
    where workspace_id=$1 and helper_id=$2 and available_until>now()
    order by topic,meeting_mode`, [workspace,userId])
  return { workspace, requests: requests.map(formatDates), availability: availability.map(formatDates) }
}

export async function writeQuickHelp(db: PoolClient, userId: string, requestId: string, input: unknown) {
  const { workspace } = await requireProfile(db,userId)
  const command = quickHelpCommand(input)
  if (!await recordRequest(db,userId,requestId,{ quickHelp: command })) return

  switch (command.type) {
    case 'proposeMeetup':
    case 'confirmMeetup':
    case 'sendMessage':
    case 'startSession':
    case 'markHelpProvided':
    case 'confirmResolved':
    case 'requestMoreHelp':
      return writeQuickHelpSession(db,workspace,userId,command)
  }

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

  const { rows: [request] } = await db.query<RequestForClaim>(`
    select q.requester_id "requesterId", ${hasTime} as "hasTime", ${canHelp} as eligible
    from loopswap.quick_help_requests q where q.workspace_id=$1 and q.id=$3 for update`, [workspace,userId,helpRequestId])
  if (!request) throw new ApiError(404,'Help request was not found.')

  if (command.type === 'claimRequest') {
    if (request.requesterId === userId) throw new ApiError(403,'You cannot claim your own request.')
    if (!request.hasTime) throw new ApiError(409,'This request has expired.')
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
