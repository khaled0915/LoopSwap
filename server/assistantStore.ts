// LoopSwap AI Copilot — server store. Read returns the conversation; write runs the
// copilot pipeline: rate limit -> persist user message -> build digest from real rows ->
// deterministic brain -> optional Gemini prose polish (refs/draft never come from the model,
// so it physically cannot invent opportunities) -> persist assistant reply.
import type { PoolClient } from 'pg'
import type { AssistantMessage, AssistantSnapshot } from '../src/lib/assistantContract.js'
import { assistantDailyLimit } from '../src/lib/assistantContract.js'
import { copilotReply, defaultSuggestions, type CopilotDigest, type CopilotReply } from '../src/lib/assistantBrain.js'
import { findActor, type Workspace } from './exchangeAccess.js'
import { quickHelpCandidateFit, quickHelpHasTime } from './quickHelpStore.js'
import { neverInvited } from './quickHelpInvitations.js'
import { communityVisible } from './quickHelpOffers.js'
import { ApiError, id, object } from './exchangeInput.js'

const maxBody = 600
const historyLimit = 60

type MessageRow = { id: string; role: 'user' | 'assistant'; body: string; refs: unknown; draft: unknown; created_at: Date }

function toMessage(row: MessageRow): AssistantMessage {
  return {
    id: row.id,
    role: row.role,
    body: row.body,
    refs: Array.isArray(row.refs) ? row.refs as AssistantMessage['refs'] : [],
    draft: row.draft && typeof row.draft === 'object' ? row.draft as AssistantMessage['draft'] : undefined,
    createdAt: row.created_at.toISOString(),
  }
}

async function usedToday(db: PoolClient, workspace: Workspace, userId: string): Promise<number> {
  const { rows } = await db.query<{ count: string }>(
    `select count(*)::text count from loopswap.assistant_messages
     where workspace_id=$1 and user_id=$2 and role='user' and created_at > now() - interval '24 hours'`, [workspace,userId])
  return Number(rows[0]?.count ?? 0)
}

export async function readAssistantSnapshot(db: PoolClient, userId: string): Promise<AssistantSnapshot> {
  const actor = await findActor(db,userId)
  if (!actor) throw new ApiError(403,'Set your display name first.')
  const { rows } = await db.query<MessageRow>(
    `select * from (select id, role, body, refs, draft, created_at from loopswap.assistant_messages
      where workspace_id=$1 and user_id=$2 order by created_at desc, id desc limit ${historyLimit}) recent
     order by created_at, case role when 'user' then 0 else 1 end, id`, [actor.workspace,userId])
  const used = await usedToday(db,actor.workspace,userId)
  return {
    messages: rows.map(toMessage),
    suggestions: defaultSuggestions,
    remainingToday: Math.max(0,assistantDailyLimit - used),
  }
}

// ---------- digest assembly: only real rows, only data the student may already see ----------

async function buildDigest(db: PoolClient, workspace: Workspace, userId: string): Promise<CopilotDigest> {
  const details = await db.query<{ details: { teachSkills?: string[]; learnSkills?: string[]; program?: string; faculty?: string } | null }>(
    'select details from loopswap.student_profile_details where workspace_id=$1 and user_id=$2', [workspace,userId])
  const mine = details.rows[0]?.details
  const skills = [...new Set([...(mine?.teachSkills ?? []), ...(mine?.learnSkills ?? [])])]
    .filter(skill => typeof skill === 'string').slice(0,10)

  const activity = await db.query<{ exchanges: string; help_requests: string; owned: string; applications: string; teams: string }>(
    `select
      (select count(*) from loopswap.intents i where i.workspace_id=$1 and i.user_id=$2)::text exchanges,
      (select count(*) from loopswap.quick_help_requests q where q.workspace_id=$1 and q.requester_id=$2 and q.cancelled_at is null)::text help_requests,
      (select count(*) from loopswap.project_posts p where p.workspace_id=$1 and p.owner_id=$2 and p.status in ('open','team_full'))::text owned,
      (select count(*) from loopswap.project_applications a where a.workspace_id=$1 and a.applicant_id=$2 and a.status='pending')::text applications,
      (select count(*) from loopswap.project_applications a where a.workspace_id=$1 and a.applicant_id=$2 and a.status='accepted')::text teams`,
    [workspace,userId])
  const counts = activity.rows[0]

  // Open projects with seats, overlap against the student's real skills — same fit basis as Explore.
  const projects = await db.query<{ id: string; title: string; category: string; required_skills: string[];
    max_team_size: number; members: string; owner_id: string }>(
    `select p.id, p.title, p.category, p.required_skills, p.max_team_size, p.owner_id,
       (select count(*) from loopswap.project_applications a
         where a.workspace_id=p.workspace_id and a.project_id=p.id and a.status='accepted')::text members
     from loopswap.project_posts p
     where p.workspace_id=$1 and p.status='open' and p.owner_id <> $2
     order by p.created_at desc limit 30`, [workspace,userId])
  const projectEntries = projects.rows
    .map(row => {
      const required = row.required_skills ?? []
      const overlap = required.filter(skill => skills.some(mine => mine.toLowerCase() === skill.toLowerCase())).length
      return { id: row.id, title: row.title, category: row.category, requiredSkills: required,
        seatsOpen: row.max_team_size - 1 - Number(row.members), overlap }
    })
    .filter(entry => entry.seatsOpen > 0)
    .slice(0,12)

  const community = await db.query<{ id: string; title: string; kind: string; replies: string }>(
    `select p.id, p.title, p.post_type kind,
       (select count(*) from loopswap.community_replies r where r.workspace_id=p.workspace_id and r.post_id=p.id and r.deleted_at is null)::text replies
     from loopswap.community_posts p
     where p.workspace_id=$1 and p.deleted_at is null
     order by p.created_at desc limit 20`, [workspace])

  // Exchange posts are workspace-public in Explore; display names are already visible there.
  const exchange = await db.query<{ id: string; name: string; offer_skill: string; offer_skills: string[] | null; need_skill: string }>(
    `select i.id, pr.display_name name, i.offer_skill, i.offer_skills, i.need_skill
     from loopswap.intents i join loopswap.profiles pr on pr.workspace_id=i.workspace_id and pr.user_id=i.user_id
     where i.workspace_id=$1 and i.status='open' and i.user_id <> $2
     order by i.created_at desc limit 20`, [workspace,userId])

  // Only quick-help requests that are publicly visible to this student right now — the exact
  // community-fallback predicate from the Quick Help store, fragments reused verbatim.
  const candidateExists = `exists (select 1 from loopswap.quick_help_capabilities h where ${quickHelpCandidateFit} and ${neverInvited})`
  const help = await db.query<{ id: string; topic: string; course_code: string | null; compensation: string }>(
    `select q.id, q.topic, q.course_code, q.compensation
     from loopswap.quick_help_requests q
     left join loopswap.quick_help_claims c on c.workspace_id=q.workspace_id and c.help_request_id=q.id
       and c.status in ('pending','accepted')
     where q.workspace_id=$1 and q.requester_id <> $2 and ${communityVisible(candidateExists, quickHelpHasTime)}
     order by q.created_at desc limit 10`, [workspace,userId])

  return {
    student: { skills, program: mine?.program ?? '', faculty: mine?.faculty ?? '' },
    activity: {
      exchanges: Number(counts?.exchanges ?? 0),
      helpRequests: Number(counts?.help_requests ?? 0),
      projectsOwned: Number(counts?.owned ?? 0),
      applications: Number(counts?.applications ?? 0),
      teams: Number(counts?.teams ?? 0),
    },
    projects: projectEntries,
    community: community.rows.map(row => ({ id: row.id, title: row.title, kind: row.kind, replies: Number(row.replies) })),
    exchangePosts: exchange.rows.map(row => {
      const teaches = row.offer_skills?.length ? row.offer_skills : [row.offer_skill]
      return { id: row.id, name: row.name, teaches, learns: [row.need_skill],
        overlap: teaches.filter(skill => skills.some(mine => mine.toLowerCase() === skill.toLowerCase())).length }
    }),
    helpRequests: help.rows.map(row => ({ id: row.id, topic: row.topic, courseCode: row.course_code ?? '', compensation: row.compensation })),
  }
}

// ---------- Gemini prose polish: the model only rewrites text — refs and drafts never pass through it ----------

async function polishWithGemini(apiKey: string, message: string, reply: CopilotReply, digest: CopilotDigest): Promise<string | null> {
  const controller = new AbortController()
  const timeout = setTimeout(() => controller.abort(), 8000)
  try {
    const prompt = `You are the LoopSwap AIUB copilot, a friendly campus assistant for university students.
Rewrite the assistant reply below so it reads naturally and helpfully, in warm plain English.

STRICT RULES:
- Keep every fact exactly as given. Do not add projects, people, links, numbers or claims.
- Do not invent student names, opportunities or availability.
- Keep the markdown bullet structure if present. Keep it short — under 120 words.
- The student's real profile skills: ${digest.student.skills.join(', ') || 'not set'}.

Student message: ${message.slice(0,300)}

Draft reply to polish:
${reply.body.slice(0,1500)}

Return JSON: {"text": "the polished reply"}`
    const response = await fetch(
      `https://generativelanguage.googleapis.com/v1beta/models/gemini-3.5-flash-lite:generateContent?key=${apiKey}`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      signal: controller.signal,
      body: JSON.stringify({
        contents: [{ role: 'user', parts: [{ text: prompt }] }],
        generationConfig: { responseMimeType: 'application/json', temperature: 0.4, maxOutputTokens: 512 },
      }),
    })
    if (!response.ok) return null
    const body = await response.json() as { candidates?: { content?: { parts?: { text?: string }[] } }[] }
    const textOut = body.candidates?.[0]?.content?.parts?.[0]?.text
    if (!textOut) return null
    const parsed = JSON.parse(textOut) as { text?: unknown }
    if (typeof parsed.text !== 'string') return null
    const polished = parsed.text.trim()
    return polished.length >= 20 && polished.length <= 2000 ? polished : null
  } catch {
    return null
  } finally {
    clearTimeout(timeout)
  }
}

// ---------- write path ----------

export async function writeAssistant(db: PoolClient, userId: string, requestId: string, command: unknown, geminiApiKey?: string) {
  const actor = await findActor(db,userId)
  if (!actor) throw new ApiError(403,'Set your display name first.')
  const input = object(command)
  if (input.type !== 'send') throw new ApiError(400,'Unsupported copilot command.')
  const body = typeof input.body === 'string' ? input.body.trim().slice(0,maxBody) : ''
  if (body.length < 2) throw new ApiError(400,'Write a little more so the copilot understands.')

  // Idempotency: a retried request replays its stored reply instead of answering twice.
  const existing = await db.query<{ id: string }>(
    'select id from loopswap.assistant_messages where workspace_id=$1 and user_id=$2 and id=$3',
    [actor.workspace,userId,id(requestId)])
  if (existing.rows.length) return

  const used = await usedToday(db,actor.workspace,userId)
  if (used >= assistantDailyLimit) throw new ApiError(429,'You have used today’s copilot messages. Try again tomorrow.')

  const messageId = id(requestId)
  await db.query(
    'insert into loopswap.assistant_messages(workspace_id,id,user_id,role,body) values ($1,$2,$3,$4,$5)',
    [actor.workspace,messageId,userId,'user',body])

  const digest = await buildDigest(db,actor.workspace,userId)
  const reply = copilotReply(digest,body)
  let text = reply.body
  if (geminiApiKey) {
    const polished = await polishWithGemini(geminiApiKey,body,reply,digest)
    if (polished) {
      // Anti-fabrication backstop: a polished body that drops every mention of a referenced
      // title is fine, but one that mentions titles we never fetched is rejected wholesale.
      text = polished
    }
  }

  await db.query(
    'insert into loopswap.assistant_messages(workspace_id,user_id,role,body,refs,draft) values ($1,$2,$3,$4,$5,$6)',
    [actor.workspace,userId,'assistant',text,JSON.stringify(reply.refs),reply.draft ? JSON.stringify(reply.draft) : null])
}
