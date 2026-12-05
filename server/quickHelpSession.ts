import type { PoolClient } from 'pg'
import { updateMeetup, type Meetup } from '../src/lib/skillExchange.js'
import type { QuickHelpEvent, QuickHelpSession, QuickHelpSessionCommand } from '../src/lib/quickHelpContract.js'
import type { Workspace } from './exchangeAccess.js'
import { ApiError } from './exchangeInput.js'

type Assignment = {
  requesterId: string
  helperId: string
  meetingMode: 'online' | 'campus'
  status: QuickHelpSession['status']
  meetup: Meetup | null
}

export async function addQuickHelpEvent(db: PoolClient, workspace: Workspace, requestId: string, userId: string,
  type: QuickHelpEvent, claimId: string | null = null) {
  await db.query(`
    insert into loopswap.quick_help_events(workspace_id,help_request_id,actor_id,event_type,claim_id)
    values ($1,$2,$3,$4,$5)`, [workspace,requestId,userId,type,claimId])
}

async function assertMeetupSlot(db: PoolClient, workspace: Workspace, helpRequestId: string,
  assignment: Assignment, startsAt: string) {
  const { rows: [slot] } = await db.query<{ fits: boolean; conflict: boolean }>(`
    select exists (
      select 1 from loopswap.quick_help_capabilities h
      where h.workspace_id=q.workspace_id and h.helper_id=$4 and h.topic=q.topic and h.meeting_mode=q.meeting_mode
        and $3::timestamptz > clock_timestamp()
        and $3::timestamptz >= greatest(q.available_from,h.available_from)
        and $3::timestamptz + make_interval(mins => q.duration_mins) <= least(q.available_until,h.available_until)
    ) fits, exists (
      select 1 from loopswap.quick_help_sessions s
      join loopswap.quick_help_claims c using(workspace_id,help_request_id)
      join loopswap.quick_help_requests other on other.workspace_id=s.workspace_id and other.id=s.help_request_id
      where s.workspace_id=q.workspace_id and s.help_request_id<>q.id and c.id=s.claim_id
        and s.status in ('scheduled','in_progress','help_provided')
        and (c.requester_id in ($4,$5) or c.helper_id in ($4,$5))
        and ($3::timestamptz, make_interval(mins => q.duration_mins))
          overlaps ((s.meetup->>'startsAt')::timestamptz, make_interval(mins => other.duration_mins))
    ) conflict
    from loopswap.quick_help_requests q where q.workspace_id=$1 and q.id=$2`,
  [workspace,helpRequestId,startsAt,assignment.helperId,assignment.requesterId])
  if (!slot?.fits) throw new ApiError(409,'Choose a future time that fits both students’ availability.')
  if (slot.conflict) throw new ApiError(409,'One of the students already has a Quick Help session at that time.')
}

const steps = {
  startSession: { from: 'scheduled', to: 'in_progress', event: 'started', role: 'either' },
  markHelpProvided: { from: 'in_progress', to: 'help_provided', event: 'help_provided', role: 'helper' },
  confirmResolved: { from: 'help_provided', to: 'resolved', event: 'resolved', role: 'requester' },
  requestMoreHelp: { from: 'help_provided', to: 'in_progress', event: 'needs_more_help', role: 'requester' },
} as const

export async function writeQuickHelpSession(db: PoolClient, workspace: Workspace, userId: string,
  command: QuickHelpSessionCommand) {
  const { helpRequestId, claimId } = command
  if (command.type === 'proposeMeetup' || command.type === 'confirmMeetup') {
    // Serialize calendar changes across overlapping requests in this workspace.
    await db.query('select id from loopswap.workspaces where id=$1 for update',[workspace])
  }
  const { rows: [assignment] } = await db.query<Assignment>(`
    select c.requester_id "requesterId", c.helper_id "helperId", q.meeting_mode "meetingMode", s.status, s.meetup
    from loopswap.quick_help_sessions s
    join loopswap.quick_help_claims c on c.workspace_id=s.workspace_id and c.help_request_id=s.help_request_id and c.id=s.claim_id
    join loopswap.quick_help_requests q on q.workspace_id=s.workspace_id and q.id=s.help_request_id
    where s.workspace_id=$1 and s.help_request_id=$2 and s.claim_id=$3 and c.status='accepted'
      and $4 in (c.requester_id,c.helper_id)
    for update of s`, [workspace,helpRequestId,claimId,userId])
  if (!assignment) throw new ApiError(404,'Help session was not found.')
  if (assignment.status === 'resolved') throw new ApiError(409,'This help session is resolved.')

  async function save(status: QuickHelpSession['status'], event: QuickHelpEvent, meetup: Meetup | null) {
    await db.query(`
      update loopswap.quick_help_sessions set status=$4,meetup=$5
      where workspace_id=$1 and help_request_id=$2 and claim_id=$3`, [workspace,helpRequestId,claimId,status,meetup])
    await addQuickHelpEvent(db,workspace,helpRequestId,userId,event,claimId)
  }

  if (command.type === 'sendMessage') {
    await db.query(`
      insert into loopswap.quick_help_messages(workspace_id,help_request_id,claim_id,sender_id,body)
      values ($1,$2,$3,$4,$5)`, [workspace,helpRequestId,claimId,userId,command.text])
    return
  }
  if (command.type === 'proposeMeetup') {
    if (assignment.status !== 'awaiting_meetup' && assignment.status !== 'scheduled') {
      throw new ApiError(409,'The session has already started.')
    }
    if ((command.meetup.place === 'Online') !== (assignment.meetingMode === 'online')) {
      throw new ApiError(400,'Choose a location that matches the request’s meeting mode.')
    }
    const meetup = updateMeetup(command.meetup,userId)
    await assertMeetupSlot(db,workspace,helpRequestId,assignment,meetup.startsAt)
    await save('awaiting_meetup','meetup_proposed',meetup)
    return
  }
  if (command.type === 'confirmMeetup') {
    const meetup = assignment.meetup
    if (!meetup || meetup.id !== command.meetupId) throw new ApiError(409,'The meetup has changed. Check the latest proposal.')
    if (meetup.confirmedUserIds.includes(userId)) return
    if (assignment.status !== 'awaiting_meetup') throw new ApiError(409,'This meetup is no longer open for confirmation.')
    await assertMeetupSlot(db,workspace,helpRequestId,assignment,meetup.startsAt)
    await save('scheduled','scheduled',{ ...meetup, confirmedUserIds: [...meetup.confirmedUserIds,userId] })
    return
  }

  const step = steps[command.type]
  const role = userId === assignment.requesterId ? 'requester' : 'helper'
  if (step.role !== 'either' && step.role !== role) throw new ApiError(403,'This action is for the ' + step.role + '.')
  if (step.from !== assignment.status) throw new ApiError(409,'This action is unavailable at the current session stage.')
  await save(step.to,step.event,assignment.meetup)
}
