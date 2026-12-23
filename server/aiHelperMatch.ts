import type { PoolClient } from 'pg'
import type { Workspace } from './exchangeAccess.js'
import { completeJson, type AiKeys, type FollowUp } from './aiCompletion.js'
import { aiItemsPerDay, aiItemsToday } from './limits.js'

// AI Smart Helper Matching — advisory only. Never creates claims, never changes status,
// never touches fees. All hard eligibility stays in SQL; this module only produces
// semantic relevance verdicts and explanations, cached per request in ai_analysis.
// Privacy: no student names, IDs, emails or chat content ever leave the server —
// candidates are pseudonymized labels mapped back locally.

type Candidate = { helperId: string; topics: string[]; courseCodes: string[]; helpMode: string }
type Verdict = { relevant: boolean; explanation: string }
export type AiAnalysis = {
  version: 1
  analyzedAt: string
  understanding: { mainSubject: string; mainTopic: string; relatedSkills: string[]; relatedConcepts: string[]; searchTerms: string[] }
  verdicts: Record<string, Verdict>
}

const MAX_CANDIDATES = 12

function text(value: unknown, max: number): string {
  return typeof value === 'string' ? value.slice(0, max) : ''
}

function strings(value: unknown, maxItems: number, maxLen: number): string[] {
  if (!Array.isArray(value)) return []
  return value.filter(item => typeof item === 'string').slice(0, maxItems).map(item => (item as string).slice(0, maxLen))
}

export function validateAnalysis(raw: unknown, labels: Map<string, string>): AiAnalysis | null {
  if (!raw || typeof raw !== 'object') return null
  const input = raw as Record<string, unknown>
  const understanding = (input.understanding ?? {}) as Record<string, unknown>
  const verdictInput = (input.verdicts ?? {}) as Record<string, unknown>
  const verdicts: Record<string, Verdict> = {}
  for (const [label, helperId] of labels) {
    const entry = verdictInput[label] as Record<string, unknown> | undefined
    if (!entry) continue
    verdicts[helperId] = {
      relevant: entry.relevant === true,
      explanation: text(entry.explanation, 280),
    }
  }
  return {
    version: 1,
    analyzedAt: new Date().toISOString(),
    understanding: {
      mainSubject: text(understanding.mainSubject, 80),
      mainTopic: text(understanding.mainTopic, 80),
      relatedSkills: strings(understanding.relatedSkills, 8, 48),
      relatedConcepts: strings(understanding.relatedConcepts, 8, 48),
      searchTerms: strings(understanding.searchTerms, 8, 48),
    },
    verdicts,
  }
}

function buildPrompt(request: { title: string; description: string; topic: string; courseCode: string | null },
  labeled: { label: string; topics: string[]; courseCodes: string[] }[]): string {
  const roster = labeled.map(c =>
    `${c.label}: declared topics [${c.topics.join('; ')}]${c.courseCodes.length ? ` courses [${c.courseCodes.join('; ')}]` : ''}`
  ).join('\n')
  return `You analyze a university peer-tutoring help request and judge which candidates have genuinely relevant declared knowledge.

Request title: ${request.title.slice(0, 120)}
Request description: ${request.description.slice(0, 800)}
Declared topic: ${request.topic}
${request.courseCode ? `Course code: ${request.courseCode}` : ''}

Candidates (pseudonymized):
${roster}

Rules:
- Judge relevance only from the declared topics and courses listed above. Never invent qualifications.
- Recognize related skills even when wording differs (e.g. "Excel formulas" matches "spreadsheet automation", "SQL joins" matches "relational databases").
- Cross-department knowledge is normal and welcome.
- Write each explanation as one concise sentence citing only the candidate's actual declared topics, without naming or addressing anyone, e.g. "Declared Excel and data analysis, closely matching this request."
- Do not use percentages or numeric scores.

Return strict JSON:
{"understanding":{"mainSubject":"...","mainTopic":"...","relatedSkills":["..."],"relatedConcepts":["..."],"searchTerms":["..."]},
"verdicts":{"A":{"relevant":true,"explanation":"..."},"B":{"relevant":false,"explanation":"..."}}}
Include every candidate label exactly once.`.slice(0, 6000)
}

const hasTime = 'q.available_until >= greatest(q.available_from, now()) + make_interval(mins => q.duration_mins)'
const maxAttempts = 3

// Reserves up to two open requests for analysis inside the caller's transaction. The reservation is
// written to ai_analysis, so parallel writes never analyse the same request twice. The provider runs
// afterwards, without a connection. A failed or abandoned request is tried again later, three times at most.
export async function analyzeOpenRequests(db: PoolClient, workspace: Workspace, keys?: AiKeys): Promise<FollowUp | undefined> {
  if (!keys) return undefined
  const { rows: open } = await db.query<{
    id: string; title: string; description: string; topic: string; courseCode: string | null; attempts: number
  }>(`
    select q.id, q.title, q.description, q.topic, q.course_code "courseCode",
      coalesce((q.ai_analysis->>'attempts')::int,0) attempts
    from loopswap.quick_help_requests q
    where q.workspace_id=$1 and q.cancelled_at is null and ${hasTime}
      and (q.ai_analysis is null or (coalesce((q.ai_analysis->>'attempts')::int,0) < ${maxAttempts} and (
        (q.ai_analysis->>'failedAt')::timestamptz < now() - interval '1 hour'
        or (q.ai_analysis->>'pendingAt')::timestamptz < now() - interval '2 minutes')))
      and ${aiItemsToday('q.workspace_id','q.requester_id')} <= ${aiItemsPerDay}
    order by q.created_at desc limit 2 for update of q skip locked`, [workspace])
  const jobs: { id: string; prompt: string; labels: Map<string,string>; reservation: string; attempts: number }[] = []
  for (const request of open) {
    const { rows: candidates } = await db.query<Candidate & { overlap: unknown }>(`
      select h.helper_id "helperId", array_agg(distinct h.topic) topics,
        array_agg(distinct h.course_code) filter (where h.course_code is not null) "courseCodes",
        min(h.help_mode) "helpMode",
        max(least(h.available_until,q.available_until)-greatest(h.available_from,q.available_from,now())) overlap
      from loopswap.quick_help_capabilities h
      join loopswap.quick_help_requests q on q.workspace_id=h.workspace_id and q.id=$2
      where h.workspace_id=$1 and h.helper_id<>q.requester_id and h.meeting_mode=q.meeting_mode
        and least(h.available_until,q.available_until) >= greatest(h.available_from,q.available_from,now()) + make_interval(mins => q.duration_mins)
        and (case q.compensation when 'free' then h.help_mode in ('volunteer','both')
             when 'paid' then h.help_mode in ('paid','both') else true end)
        and not exists (select 1 from loopswap.quick_help_claims previous
          where previous.workspace_id=h.workspace_id and previous.help_request_id=q.id
            and previous.helper_id=h.helper_id and previous.status='relayed')
      group by h.helper_id
      order by overlap desc nulls last
      limit ${MAX_CANDIDATES}`, [workspace, request.id])
    if (!candidates.length) continue

    const labels = new Map<string, string>()
    const labeled = candidates.map((candidate, index) => {
      const label = String.fromCharCode(65 + index)
      labels.set(label, candidate.helperId)
      return { label, topics: candidate.topics, courseCodes: candidate.courseCodes ?? [] }
    })
    const reservation = new Date().toISOString()
    const attempts = request.attempts + 1
    await save(db,workspace,request.id,{ pendingAt: reservation, attempts })
    jobs.push({ id: request.id, prompt: buildPrompt(request,labeled), labels, reservation, attempts })
  }
  if (!jobs.length) return undefined
  return { run: async signal => {
    const results = await Promise.all(jobs.map(async job => ({ ...job,
      analysis: validateAnalysis(await completeJson(keys,job.prompt,1024,signal),job.labels) })))
    return async store => {
      for (const { id, analysis, reservation, attempts } of results) {
        await save(store,workspace,id,analysis ?? { failedAt: new Date().toISOString(), attempts },reservation)
      }
    }
  } }
}

// With a reservation, only the attempt that still holds it may write its result.
async function save(db: PoolClient, workspace: Workspace, id: string, value: object, reservation: string | null = null) {
  await db.query(`
    update loopswap.quick_help_requests set ai_analysis=$3::jsonb
    where workspace_id=$1 and id=$2 and ($4::text is null or ai_analysis->>'pendingAt'=$4)`,
  [workspace, id, JSON.stringify(value), reservation])
}
