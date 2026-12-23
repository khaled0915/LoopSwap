import type { PoolClient } from 'pg'
import type { ApplicationView, Compatibility, ProjectNotification, ProjectsSnapshot, ProjectView, TeamMember } from '../src/lib/projectContract.js'
import type { ChatMessage } from '../src/lib/skillExchange.js'
import { applicantSkills, deterministicCompatibility, matchedSkills, missingSkills } from '../src/lib/projectFit.js'
import { projectCommand } from '../src/lib/projectInput.js'
import type { ProjectAnalysis } from './projectMatch.js'
import { analyzeProject, refineCompatibility } from './projectMatch.js'
import type { AiKeys, FollowUp } from './aiCompletion.js'
import { aiItemsPerDay, aiItemsToday, enforceLimit } from './limits.js'
import { findActor, recordRequest, type Workspace } from './exchangeAccess.js'
import { ApiError } from './exchangeInput.js'

type PostRow = {
  id: string; owner_id: string; title: string; description: string; category: ProjectView['category']
  objectives: string; required_skills: string[]; desired_roles: string[]; max_team_size: number
  duration: string; availability: string; collaboration: ProjectView['collaboration']
  status: ProjectView['status']; ai_analysis: ProjectAnalysis | null; created_at: Date
  owner_name: string; owner_program: string | null; owner_faculty: string | null; owner_university: string | null
}
type ApplicationRow = {
  project_id: string; applicant_id: string; skills: string[]; contribution: string; experience: string
  availability: string; motivation: string; status: ApplicationView['status']; compatibility: Compatibility | null
  created_at: Date; responded_at: Date | null; applicant_name: string; applicant_program: string | null
  applicant_faculty: string | null; applicant_university: string | null; profile_skills: string[] | null
}

async function requireProfile(db: PoolClient, userId: string) {
  const actor = await findActor(db,userId)
  if (!actor) throw new ApiError(403,'Set your display name first.')
  return actor
}

const postColumns = `
  select p.id, p.owner_id, p.title, p.description, p.category, p.objectives, p.required_skills, p.desired_roles,
    p.max_team_size, p.duration, p.availability, p.collaboration, p.status, p.ai_analysis, p.created_at,
    o.display_name owner_name, od.details->>'program' owner_program, od.details->>'faculty' owner_faculty,
    od.details->>'university' owner_university
  from loopswap.project_posts p
  join loopswap.profiles o on o.workspace_id=p.workspace_id and o.user_id=p.owner_id
  left join loopswap.student_profile_details od on od.workspace_id=p.workspace_id and od.user_id=p.owner_id`

async function readNotifications(db: PoolClient, workspace: Workspace, userId: string): Promise<ProjectNotification[]> {
  const { rows } = await db.query<{ id: string; project_id: string; kind: ProjectNotification['kind'];
    title: string; body: string; created_at: Date; read: boolean }>(`
    select id, project_id, kind, title, body, created_at, read_at is not null read
    from loopswap.project_notifications where workspace_id=$1 and user_id=$2
    order by created_at desc, id limit 20`, [workspace,userId])
  return rows.map(row => ({ id: row.id, projectId: row.project_id, kind: row.kind,
    title: row.title, body: row.body, createdAt: row.created_at.toISOString(), read: row.read }))
}

async function readProjects(db: PoolClient, workspace: Workspace, userId: string): Promise<ProjectsSnapshot> {
  // Recruitment posts are public inside the workspace while they are open or full; closed and
  // completed projects stay visible only to students already involved with them.
  const { rows: posts } = await db.query<PostRow>(postColumns + `
    where p.workspace_id=$1 and (
      p.status in ('open','team_full') or p.owner_id=$2
      or exists (select 1 from loopswap.project_applications a
        where a.workspace_id=p.workspace_id and a.project_id=p.id and a.applicant_id=$2)
    )
    order by p.created_at desc, p.id`, [workspace,userId])
  const notifications = await readNotifications(db,workspace,userId)
  if (!posts.length) return { workspace, projects: [], notifications }

  const ids = posts.map(post => post.id)
  const { rows: applications } = await db.query<ApplicationRow>(`
    select a.project_id, a.applicant_id, a.skills, a.contribution, a.experience, a.availability, a.motivation,
      a.status, a.compatibility, a.created_at, a.responded_at,
      ap.display_name applicant_name, ad.details->>'program' applicant_program, ad.details->>'faculty' applicant_faculty,
      ad.details->>'university' applicant_university,
      case when ad.details ? 'teachSkills' then (select array_agg(value) from jsonb_array_elements_text(ad.details->'teachSkills') value) end profile_skills
    from loopswap.project_applications a
    join loopswap.profiles ap on ap.workspace_id=a.workspace_id and ap.user_id=a.applicant_id
    left join loopswap.student_profile_details ad on ad.workspace_id=a.workspace_id and ad.user_id=a.applicant_id
    where a.workspace_id=$1 and a.project_id=any($2::uuid[])
    order by a.created_at, a.applicant_id`, [workspace,ids])

  const memberPostIds = new Set<string>()
  const byPost = new Map<string, ApplicationRow[]>()
  for (const row of applications) {
    byPost.set(row.project_id, [...(byPost.get(row.project_id) ?? []),row])
    if (row.applicant_id === userId && row.status === 'accepted') memberPostIds.add(row.project_id)
  }
  for (const post of posts) if (post.owner_id === userId) memberPostIds.add(post.id)

  const { rows: messages } = memberPostIds.size ? await db.query<{
    project_id: string; id: string; author_id: string; body: string; created_at: Date; author_name: string
  }>(`select m.project_id, m.id, m.author_id, m.body, m.created_at, ap.display_name author_name
    from loopswap.project_messages m
    join loopswap.profiles ap on ap.workspace_id=m.workspace_id and ap.user_id=m.author_id
    where m.workspace_id=$1 and m.project_id=any($2::uuid[]) order by m.created_at, m.id`, [workspace,[...memberPostIds]]) : { rows: [] }
  const messagesByPost = new Map<string, (ChatMessage & { authorName?: string })[]>()
  for (const row of messages) {
    messagesByPost.set(row.project_id, [...(messagesByPost.get(row.project_id) ?? []),
      { id: row.id, userId: row.author_id, text: row.body, sentAt: row.created_at.toISOString(), authorName: row.author_name }])
  }

  const { rows: [viewer] } = await db.query<{ skills: string[] | null }>(`
    select case when details ? 'teachSkills' then (select array_agg(value) from jsonb_array_elements_text(details->'teachSkills') value) end skills
    from loopswap.student_profile_details where workspace_id=$1 and user_id=$2`, [workspace,userId])
  const viewerSkills = viewer?.skills ?? []

  const projects: ProjectView[] = posts.map(post => {
    const rows = byPost.get(post.id) ?? []
    const accepted = rows.filter(row => row.status === 'accepted')
    const own = post.owner_id === userId
    const members: TeamMember[] = [
      { id: post.owner_id, name: post.owner_name, program: post.owner_program, faculty: post.owner_faculty, university: post.owner_university,
        skills: [], owner: true, joinedAt: post.created_at.toISOString() },
      ...accepted.map(row => ({ id: row.applicant_id, name: row.applicant_name, program: row.applicant_program,
        faculty: row.applicant_faculty, university: row.applicant_university, skills: row.profile_skills ?? [], owner: false,
        joinedAt: (row.responded_at ?? row.created_at).toISOString() })),
    ]
    const mine = rows.find(row => row.applicant_id === userId) ?? null
    const member = own || (!!mine && mine.status === 'accepted')
    const matched = matchedSkills(post.required_skills, viewerSkills)
    const semanticMatched = post.ai_analysis
      ? matchedSkills(post.ai_analysis.relatedSkills.filter(skill => !post.required_skills.includes(skill)), viewerSkills) : []
    return {
      title: post.title, description: post.description, category: post.category, objectives: post.objectives,
      requiredSkills: post.required_skills, desiredRoles: post.desired_roles, maxTeamSize: post.max_team_size,
      duration: post.duration, availability: post.availability, collaboration: post.collaboration,
      id: post.id, ownerId: post.owner_id, ownerName: post.owner_name, ownerProgram: post.owner_program,
      ownerFaculty: post.owner_faculty, ownerUniversity: post.owner_university, ownerSkills: [],
      status: post.status, members, openSeats: post.max_team_size - members.length,
      applications: own ? rows.map(row => ({
        applicantId: row.applicant_id, applicantName: row.applicant_name, applicantProgram: row.applicant_program,
        applicantFaculty: row.applicant_faculty, applicantUniversity: row.applicant_university, profileSkills: row.profile_skills ?? [],
        skills: row.skills, contribution: row.contribution, experience: row.experience, availability: row.availability,
        motivation: row.motivation, status: row.status, compatibility: row.compatibility, createdAt: row.created_at.toISOString(),
      })) : [],
      myApplication: mine ? { status: mine.status, skills: mine.skills, contribution: mine.contribution,
        experience: mine.experience, availability: mine.availability, motivation: mine.motivation,
        compatibility: mine.compatibility, createdAt: mine.created_at.toISOString() } : null,
      canApply: !own && !mine && post.status === 'open',
      messages: member ? (messagesByPost.get(post.id) ?? []) : [],
      member, createdAt: post.created_at.toISOString(),
      fit: own ? null : {
        matchedSkills: matched, missingSkills: missingSkills(post.required_skills, viewerSkills),
        complementary: semanticMatched.length > 0,
        explanation: post.ai_analysis?.summary ?? null,
      },
    }
  })
  return { workspace, projects, notifications }
}

export async function readProjectsSnapshot(db: PoolClient, userId: string): Promise<ProjectsSnapshot> {
  const { workspace } = await requireProfile(db,userId)
  return readProjects(db,workspace,userId)
}

async function notify(db: PoolClient, workspace: Workspace, userId: string, projectId: string,
  kind: ProjectNotification['kind'], title: string, body: string) {
  await db.query(`insert into loopswap.project_notifications(workspace_id,id,user_id,project_id,kind,title,body)
    values ($1,gen_random_uuid(),$2,$3,$4,$5,$6)`, [workspace,userId,projectId,kind,title.slice(0,120),body.slice(0,300)])
}

const memberCount = `1 + (select count(*) from loopswap.project_applications a
  where a.workspace_id=p.workspace_id and a.project_id=p.id and a.status='accepted')`

async function refreshTeamStatus(db: PoolClient, workspace: Workspace, projectId: string) {
  // Capacity bookkeeping always derives from real membership: full when the seats are taken,
  // otherwise open again — but never resurrect closed or completed projects.
  await db.query(`
    update loopswap.project_posts p set status = case
        when ${memberCount} >= p.max_team_size then 'team_full' else 'open' end,
      status_changed_at = now()
    where p.workspace_id=$1 and p.id=$2 and p.status in ('open','team_full')
      and p.status <> case when ${memberCount} >= p.max_team_size then 'team_full' else 'open' end`,
  [workspace,projectId])
}

async function mayUseAi(db: PoolClient, workspace: Workspace, userId: string) {
  const { rows: [{ allowed }] } = await db.query<{ allowed: boolean }>(`select ${aiItemsToday('$1','$2')} <= ${aiItemsPerDay} allowed`,[workspace,userId])
  return allowed
}

export async function writeProjects(db: PoolClient, userId: string, requestId: string, input: unknown,
  newAccount: boolean, keys?: AiKeys): Promise<FollowUp | void> {
  const { workspace } = await requireProfile(db,userId)
  const command = projectCommand(input)
  if (!await recordRequest(db,userId,requestId,{ projects: command })) return

  if (command.type === 'readNotifications') {
    await db.query(`update loopswap.project_notifications set read_at=now()
      where workspace_id=$1 and user_id=$2 and read_at is null`, [workspace,userId])
    return
  }

  const { projectId } = command
  if (command.type === 'createPost') await enforceLimit(db,workspace,userId,'projectPost',newAccount)
  if (command.type === 'apply') await enforceLimit(db,workspace,userId,'application',newAccount)
  if (command.type === 'sendMessage') await enforceLimit(db,workspace,userId,'chatMessage',newAccount)

  if (command.type === 'createPost') {
    const { title,description,category,objectives,requiredSkills,desiredRoles,maxTeamSize,duration,availability,collaboration } = command.post
    const { rowCount } = await db.query(`
      insert into loopswap.project_posts(workspace_id,id,owner_id,title,description,category,objectives,
        required_skills,desired_roles,max_team_size,duration,availability,collaboration)
      values ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13) on conflict(workspace_id,id) do nothing`,
    [workspace,projectId,userId,title,description,category,objectives,requiredSkills,desiredRoles,maxTeamSize,duration,availability,collaboration])
    if (!rowCount) throw new ApiError(409,'Use a new project ID.')
    if (!keys || !await mayUseAi(db,workspace,userId)) return
    return { run: async signal => {
      const analysis = await analyzeProject(command.post,keys,signal)
      return analysis ? async store => {
        await store.query(`update loopswap.project_posts set ai_analysis=$3 where workspace_id=$1 and id=$2 and ai_analysis is null`,
          [workspace,projectId,JSON.stringify(analysis)])
      } : undefined
    } }
  }

  const { rows: [post] } = await db.query<{ owner_id: string; status: ProjectView['status']; title: string;
    max_team_size: number; category: ProjectView['category']; objectives: string; required_skills: string[]; desired_roles: string[] }>(`
    select owner_id, status, title, max_team_size, category, objectives, required_skills, desired_roles
    from loopswap.project_posts p where workspace_id=$1 and id=$2 for no key update`, [workspace,projectId])
  if (!post) throw new ApiError(404,'Project not found.')
  const own = post.owner_id === userId

  if (command.type === 'setStatus') {
    if (!own) throw new ApiError(403,'Only the project owner can change its status.')
    if (post.status === 'completed') throw new ApiError(409,'A completed project stays completed.')
    if (command.status !== 'open') {
      if (post.status === command.status) return
      await db.query(`update loopswap.project_posts set status=$3, status_changed_at=now()
        where workspace_id=$1 and id=$2`, [workspace,projectId,command.status])
    } else {
      if (post.status === 'open' || post.status === 'team_full') return
      await db.query(`update loopswap.project_posts set status='open', status_changed_at=now()
        where workspace_id=$1 and id=$2 and status='closed'`, [workspace,projectId])
      await refreshTeamStatus(db,workspace,projectId)
    }
    return
  }

  if (command.type === 'apply') {
    if (own) throw new ApiError(403,'You cannot apply to your own project.')
    if (post.status !== 'open') throw new ApiError(409,
      post.status === 'team_full' ? 'This team is full and no longer accepting applications.' : 'This project is no longer accepting applications.')
    const { skills,contribution,experience,availability,motivation } = command.application
    const { rowCount } = await db.query(`
      insert into loopswap.project_applications(workspace_id,project_id,applicant_id,skills,contribution,experience,availability,motivation)
      values ($1,$2,$3,$4,$5,$6,$7,$8) on conflict do nothing`,
    [workspace,projectId,userId,skills,contribution,experience,availability,motivation])
    if (!rowCount) throw new ApiError(409,'You have already applied to this project.')
    // The rule-based score is saved with the application. AI may refine it after the write is committed.
    const { rows: [profile] } = await db.query<{ skills: string[] | null }>(`
      select case when details ? 'teachSkills' then (select array_agg(value) from jsonb_array_elements_text(details->'teachSkills') value) end skills
      from loopswap.student_profile_details where workspace_id=$1 and user_id=$2`, [workspace,userId])
    const profileSkills = profile?.skills ?? []
    const base = deterministicCompatibility({ requiredSkills: post.required_skills },applicantSkills(command.application,profileSkills))
    const score = (on: PoolClient, compatibility: Compatibility) => on.query(`update loopswap.project_applications set compatibility=$4
      where workspace_id=$1 and project_id=$2 and applicant_id=$3`, [workspace,projectId,userId,JSON.stringify(compatibility)])
    await score(db,base)
    const { rows: [owner] } = await db.query<{ name: string }>(
      'select display_name name from loopswap.profiles where workspace_id=$1 and user_id=$2', [workspace,userId])
    await notify(db,workspace,post.owner_id,projectId,'application',
      `${owner?.name ?? 'A student'} applied to "${post.title}"`,
      `${skills.slice(0,4).join(', ')} — open the project to review their application.`)
    if (!keys || !await mayUseAi(db,workspace,userId)) return
    return { run: async signal => {
      const refined = await refineCompatibility({
        post: { title: post.title, category: post.category, objectives: post.objectives,
          requiredSkills: post.required_skills, desiredRoles: post.desired_roles },
        application: command.application, profileSkills,
      },base,keys,signal)
      return refined ? async store => { await score(store,refined) } : undefined
    } }
  }

  if (command.type === 'sendMessage') {
    const { rows: [membership] } = await db.query<{ member: boolean }>(`
      select ($3::boolean or exists (select 1 from loopswap.project_applications a
        where a.workspace_id=$1 and a.project_id=$2 and a.applicant_id=$4 and a.status='accepted')) member`,
    [workspace,projectId,own,userId])
    if (!membership?.member) throw new ApiError(403,'Only team members can write project messages.')
    await db.query(`insert into loopswap.project_messages(workspace_id,project_id,id,author_id,body)
      values ($1,$2,gen_random_uuid(),$3,$4)`, [workspace,projectId,userId,command.text])
    return
  }

  const applicantId = command.type === 'withdrawApplication' ? userId
    : command.type === 'acceptApplication' || command.type === 'rejectApplication' ? command.applicantId
    : command.type === 'removeMember' ? command.memberId : userId
  const { rows: [application] } = await db.query<{ applicant_id: string; status: ApplicationView['status'] }>(`
    select applicant_id, status from loopswap.project_applications
    where workspace_id=$1 and project_id=$2 and applicant_id=$3`, [workspace,projectId,applicantId])

  if (command.type === 'withdrawApplication') {
    if (!application || !['pending','accepted'].includes(application.status)) throw new ApiError(404,'No live application to withdraw.')
    const leaving = application.status === 'accepted'
    await db.query(`update loopswap.project_applications set status='withdrawn', responded_at=coalesce(responded_at,now())
      where workspace_id=$1 and project_id=$2 and applicant_id=$3`, [workspace,projectId,userId])
    if (leaving) await refreshTeamStatus(db,workspace,projectId)
    return
  }

  if (command.type === 'acceptApplication' || command.type === 'rejectApplication') {
    if (!own) throw new ApiError(403,'Only the project owner reviews applications.')
    if (!application || application.status !== 'pending') throw new ApiError(404,'No pending application from this student.')
    if (command.type === 'rejectApplication') {
      await db.query(`update loopswap.project_applications set status='rejected', responded_at=now()
        where workspace_id=$1 and project_id=$2 and applicant_id=$3`, [workspace,projectId,command.applicantId])
      await notify(db,workspace,command.applicantId,projectId,'rejected',
        `Application update for "${post.title}"`,'The project owner decided not to move forward this time.')
      return
    }
    // Accepting is the capacity-critical write: the post row is locked above, so concurrent
    // acceptances cannot overfill the team.
    if (post.status !== 'open' && post.status !== 'team_full') throw new ApiError(409,'This project is not accepting new members.')
    const { rows: [count] } = await db.query<{ total: number }>(`
      select (1 + (select count(*) from loopswap.project_applications a
        where a.workspace_id=$1 and a.project_id=$2 and a.status='accepted'))::int total`, [workspace,projectId])
    if (count.total >= post.max_team_size) throw new ApiError(409,'This team is already full.')
    await db.query(`update loopswap.project_applications set status='accepted', responded_at=now()
      where workspace_id=$1 and project_id=$2 and applicant_id=$3`, [workspace,projectId,command.applicantId])
    await notify(db,workspace,command.applicantId,projectId,'accepted',
      `You joined "${post.title}"`,'The project owner accepted your application. Open the project to meet your team.')
    if (count.total + 1 >= post.max_team_size) {
      await refreshTeamStatus(db,workspace,projectId)
      await notify(db,workspace,post.owner_id,projectId,'team_full',
        `"${post.title}" is now full`,'Your team reached its maximum size and applications are closed.')
    }
    return
  }

  if (command.type === 'removeMember') {
    if (!own) throw new ApiError(403,'Only the project owner manages team members.')
    if (!application || application.status !== 'accepted') throw new ApiError(404,'This student is not on the team.')
    await db.query(`update loopswap.project_applications set status='removed', responded_at=now()
      where workspace_id=$1 and project_id=$2 and applicant_id=$3`, [workspace,projectId,command.memberId])
    await notify(db,workspace,command.memberId,projectId,'removed',
      `Team update for "${post.title}"`,'The project owner removed you from the team.')
    await refreshTeamStatus(db,workspace,projectId)
    return
  }

  throw new ApiError(400,'Unknown project action.')
}
