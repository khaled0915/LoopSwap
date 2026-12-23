import type { PoolClient } from 'pg'
import { findSwapRings } from '../src/lib/cycleEngine.js'
import { personas, transition, type ChatMessage, type Intent, type ExchangeState, type Member, type Profile, type Ring } from '../src/lib/skillExchange.js'
import { emptyExchange, type CampusSnapshot } from '../src/lib/campusContract.js'
import { ApiError, exchangeCommand, object, text } from './exchangeInput.js'
import { findActor, recordRequest, type Workspace } from './exchangeAccess.js'
import { enforceLimit } from './limits.js'
import { awardCompletedRings, clearExchangeAwards } from './contributions.js'
import { readProfileDetails, updateProfile } from './studentProfiles.js'

type MemberRow = Member & { ringId: string }
type MessageRow = Omit<ChatMessage,'sentAt'> & { ringId: string; sentAt: Date }

async function loadWorkspace(db: PoolClient, workspace: Workspace): Promise<ExchangeState> {
  const { rows: profiles } = await db.query<Profile>(`
    select user_id id, display_name name from loopswap.profiles where workspace_id=$1`, [workspace])
  const { rows: intents } = await db.query<Intent>(`
    select i.id, i.user_id "userId", p.display_name "userName", i.offer_skill "offerSkill", i.need_skill "needSkill",
      i.course_code "courseCode", i.slot, i.campus_spot "campusSpot", i.duration_mins "durationMins", i.kind, i.status,
      i.offer_skills "offerSkills",
      d.details->>'program' "userProgram", d.details->>'faculty' "userFaculty", d.details->>'university' "userUniversity"
    from loopswap.intents i join loopswap.profiles p on p.user_id=i.user_id
    left join loopswap.student_profile_details d on d.workspace_id=i.workspace_id and d.user_id=i.user_id
    where i.workspace_id=$1 order by i.created_at,i.id`, [workspace])
  const { rows: rings } = await db.query<Omit<Ring,'members'>>(`
    select id, status, meetup from loopswap.rings where workspace_id=$1 order by created_at,id`, [workspace])
  const { rows: members } = await db.query<MemberRow>(`
    select ring_id "ringId", intent_id "intentId", accepted, completed
    from loopswap.members where workspace_id=$1 order by ring_id, position`, [workspace])
  const byRing = new Map<string, Member[]>()
  for (const { ringId, ...member } of members) {
    const list = byRing.get(ringId) ?? []
    list.push(member)
    byRing.set(ringId, list)
  }
  return { profiles, intents, rings: rings.map(r => ({ ...r, members: byRing.get(r.id) ?? [] })) }
}

export async function readExchange(db: PoolClient, userId: string): Promise<CampusSnapshot> {
  const actor = await findActor(db, userId)
  if (!actor) return { profile: null, workspace: 'campus', market: emptyExchange }
  const { workspace, ...profile } = actor
  const full = await loadWorkspace(db, workspace)
  const ownerById = new Map(full.intents.map(intent => [intent.id, intent.userId]))
  const rings = full.rings.filter(ring => ring.members.some(member => ownerById.get(member.intentId) === userId))
  const ringIntents = new Set(rings.flatMap(ring => ring.members.map(member => member.intentId)))
  const intents = full.intents.filter(i => i.status === 'open' || i.userId === userId || ringIntents.has(i.id))
  const { rows: messages } = await db.query<MessageRow>(`
    select m.ring_id "ringId", m.id, m.user_id "userId", m.body text, m.sent_at "sentAt"
    from loopswap.messages m join loopswap.members participant
      on participant.workspace_id=m.workspace_id and participant.ring_id=m.ring_id
    where m.workspace_id=$1 and participant.user_id=$2 order by m.sent_at,m.id`, [workspace,userId])
  const byRing = new Map<string, ChatMessage[]>()
  for (const { ringId, sentAt, ...message } of messages) {
    const list = byRing.get(ringId) ?? []
    list.push({ ...message, sentAt: sentAt.toISOString() })
    byRing.set(ringId,list)
  }
  const activeIntents = full.intents.filter(i => i.status === 'open' || i.status === 'in_ring')
  const visibleUsers = new Set(intents.map(i => i.userId))
  return { profile: { ...profile, details: await readProfileDetails(db,workspace,userId) }, workspace, market: {
    profiles: [profile], intents, rings: rings.map(r => ({ ...r, messages: byRing.get(r.id) ?? [] })),
    busyUserIds: [...new Set(activeIntents.filter(i => i.status === 'in_ring' && visibleUsers.has(i.userId)).map(i => i.userId))],
    counts: {
      direct: findSwapRings(activeIntents.map(i => ({ ...i, status: 'open' }))).directMatchCount,
      active: full.rings.filter(r => r.status === 'proposed' || r.status === 'locked').reduce((n,r) => n + r.members.length, 0),
    },
  } }
}

async function persistChanges(db: PoolClient, workspace: Workspace, before: ExchangeState, next: ExchangeState, reset: boolean) {
  if (reset) {
    await db.query('delete from loopswap.rings where workspace_id=$1', [workspace])
    await db.query('delete from loopswap.intents where workspace_id=$1', [workspace])
  }
  const previousIntents = new Map(before.intents.map(i => [i.id, i]))
  const owners = new Map(next.intents.map(i => [i.id, i.userId]))
  for (const intent of next.intents) {
    const previous = previousIntents.get(intent.id)
    if (!reset && previous === intent) continue
    await db.query(`insert into loopswap.intents(workspace_id,id,user_id,offer_skill,need_skill,course_code,slot,
        campus_spot,duration_mins,kind,status,offer_skills) values ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12)
      on conflict(workspace_id,id) do update set status=excluded.status,offer_skill=excluded.offer_skill`,
    [workspace,intent.id,intent.userId,intent.offerSkill,intent.needSkill,intent.courseCode ?? null,
      intent.slot,intent.campusSpot,intent.durationMins,intent.kind,intent.status,intent.offerSkills ?? null])
  }
  const previousRings = new Map(before.rings.map(ring => [ring.id, ring]))
  for (const ring of next.rings) {
    const previous = previousRings.get(ring.id)
    if (previous === ring) continue
    await db.query(`insert into loopswap.rings(workspace_id,id,status,meetup) values ($1,$2,$3,$4)
      on conflict(workspace_id,id) do update set status=excluded.status,meetup=excluded.meetup`,
    [workspace,ring.id,ring.status,ring.meetup ?? null])
    const active = ring.status === 'proposed' || ring.status === 'locked'
    for (const [position, member] of ring.members.entries()) {
      await db.query(`insert into loopswap.members(workspace_id,ring_id,user_id,intent_id,position,active,accepted,completed)
        values ($1,$2,$3,$4,$5,$6,$7,$8) on conflict(workspace_id,ring_id,user_id)
        do update set active=excluded.active, accepted=excluded.accepted, completed=excluded.completed`,
      [workspace,ring.id,owners.get(member.intentId),member.intentId,position,active,member.accepted,member.completed])
    }
    for (const message of ring.messages ?? []) {
      await db.query('insert into loopswap.messages(workspace_id,ring_id,id,user_id,body,sent_at) values ($1,$2,$3,$4,$5,$6)',
        [workspace,ring.id,message.id,message.userId,message.text,message.sentAt])
    }
  }
}

export async function writeExchange(db: PoolClient, userId: string, requestId: string, input: unknown, newAccount: boolean) {
  const body = object(input)
  if (!await recordRequest(db,userId,requestId,body)) return
  if (body.type === 'profile') {
    await db.query(`insert into loopswap.profiles(user_id,workspace_id,display_name) values ($1,'campus',$2)
      on conflict(user_id) do nothing`, [userId,text(body.name,'a display name',40,2)])
    return
  }
  const actor = await findActor(db,userId)
  if (!actor) throw new ApiError(403,'Set your display name first.')
  if (body.type === 'updateProfile') return updateProfile(db,actor,body)
  const showcase = actor.workspace === 'showcase'
  const command = exchangeCommand(body,actor,showcase)
  const { workspace } = actor
  if (command.type === 'post') await enforceLimit(db,workspace,userId,command.post.targetIntentId ? 'directRequest' : 'swapPost',newAccount)
  if (command.type === 'sendMessage') await enforceLimit(db,workspace,userId,'chatMessage',newAccount)
  // Serialize decisions for one workspace, including release-and-rematch on cancellation.
  await db.query('select id from loopswap.workspaces where id=$1 for update',[workspace])
  const before = await loadWorkspace(db,workspace)
  if ('ringId' in command && command.type !== 'simulate' && !before.rings.some(r => r.id === command.ringId &&
    r.members.some(m => before.intents.some(i => i.id === m.intentId && i.userId === userId)))) {
    throw new ApiError(404,'Ring was not found.')
  }
  if (command.type === 'reset' && !personas.every(name => before.profiles.some(p => p.name === name))) {
    throw new ApiError(409,'Provision all four showcase accounts first.')
  }
  if (command.type === 'post') {
    const existing = before.intents.find(i => i.id === command.post.id)
    if (existing && existing.userId !== userId) throw new ApiError(409,'This request ID is unavailable.')
    if (existing && (['offerSkill','needSkill','slot','campusSpot','durationMins','kind','courseCode'] as const)
      .some(field => (existing[field] ?? '') !== (command.post[field] ?? ''))) {
      throw new ApiError(409,'A different version of this request was already saved. Check My Requests before posting again.')
    }
  }
  const next = transition(before,command)
  await persistChanges(db,workspace,before,next,command.type === 'reset')
  if (command.type === 'reset') await clearExchangeAwards(db,workspace)
  await awardCompletedRings(db,workspace,before,next)
}
