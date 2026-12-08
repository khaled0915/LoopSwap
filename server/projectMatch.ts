import type { PoolClient } from 'pg'
import type { Compatibility, ProjectDraft } from '../src/lib/projectContract.js'
import { deterministicCompatibility } from '../src/lib/projectFit.js'

// AI project matching — advisory only. Never accepts or rejects applications, never changes
// status. Deterministic skill overlap is computed locally; Gemini only refines the semantic
// read (complementary skills, honest explanations). Everything degrades gracefully to the
// deterministic path when no key is configured or the model is unreachable.
// Privacy: no student names, IDs or emails ever leave the server — only the project fields
// and the applicant's own application text, exactly the same posture as Quick Help matching.

const MODEL = 'gemini-3.5-flash-lite'
const TIMEOUT_MS = 8000

export type ProjectAnalysis = {
  version: 1
  analyzedAt: string
  relatedSkills: string[]
  complementarySkills: string[]
  summary: string
}

function text(value: unknown, max: number): string {
  return typeof value === 'string' ? value.slice(0, max) : ''
}

function strings(value: unknown, maxItems: number, maxLen: number): string[] {
  if (!Array.isArray(value)) return []
  return value.filter(item => typeof item === 'string').slice(0, maxItems).map(item => (item as string).slice(0, maxLen))
}

async function callGemini(apiKey: string, prompt: string, maxOutputTokens = 1024): Promise<unknown> {
  const controller = new AbortController()
  const timeout = setTimeout(() => controller.abort(), TIMEOUT_MS)
  try {
    const response = await fetch(
      `https://generativelanguage.googleapis.com/v1beta/models/${MODEL}:generateContent?key=${apiKey}`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      signal: controller.signal,
      body: JSON.stringify({
        contents: [{ role: 'user', parts: [{ text: prompt }] }],
        generationConfig: { responseMimeType: 'application/json', temperature: 0.2, maxOutputTokens },
      }),
    })
    if (!response.ok) return null
    const body = await response.json() as { candidates?: { content?: { parts?: { text?: string }[] } }[] }
    const textOut = body.candidates?.[0]?.content?.parts?.[0]?.text
    if (!textOut) return null
    return JSON.parse(textOut)
  } catch {
    return null
  } finally {
    clearTimeout(timeout)
  }
}

export function validateProjectAnalysis(raw: unknown): ProjectAnalysis | null {
  if (!raw || typeof raw !== 'object') return null
  const input = raw as Record<string, unknown>
  return {
    version: 1,
    analyzedAt: new Date().toISOString(),
    relatedSkills: strings(input.relatedSkills, 8, 40),
    complementarySkills: strings(input.complementarySkills, 8, 40),
    summary: text(input.summary, 280),
  }
}

// Semantic expansion of one project post: which skills are related to the requirements and
// which complementary skills would strengthen a team. Cached on the post row so explore
// recommendations cost no per-viewer AI calls.
export async function analyzeProject(post: ProjectDraft, geminiApiKey?: string): Promise<ProjectAnalysis | null> {
  if (!geminiApiKey) return null
  const prompt = `You are analyzing a university student project recruitment post.
Project title: ${post.title}
Category: ${post.category}
Description: ${post.description}
Objectives: ${post.objectives}
Required skills: ${post.requiredSkills.join(', ')}
Desired team roles: ${post.desiredRoles.join(', ')}

Answer as JSON with exactly these keys:
- "relatedSkills": up to 8 skills closely related to the required skills that a good teammate might have instead (lowercase, short)
- "complementarySkills": up to 8 skills NOT in the requirements that would complement this team (lowercase, short)
- "summary": one honest sentence about what kind of teammate this project needs most
Only use information present above. No invented details.`
  return validateProjectAnalysis(await callGemini(geminiApiKey, prompt))
}

export function validateCompatibility(raw: unknown, base: Compatibility): Compatibility | null {
  if (!raw || typeof raw !== 'object') return null
  const input = raw as Record<string, unknown>
  const score = Number(input.score)
  if (!Number.isFinite(score)) return null
  return {
    score: Math.max(0, Math.min(100, Math.round(score))),
    explanation: text(input.explanation, 280) || base.explanation,
    matchedSkills: base.matchedSkills,
    complementarySkills: base.complementarySkills,
  }
}

// Compatibility for one application. The deterministic base is always computed locally from
// real student-provided skills; Gemini only re-scores holistically and writes the explanation.
// The prompt instructs the model to use only what the applicant actually wrote.
export async function scoreApplication(input: {
  post: Pick<ProjectDraft, 'title' | 'category' | 'requiredSkills' | 'desiredRoles' | 'objectives'>
  application: { skills: string[]; contribution: string; experience: string; availability: string; motivation: string }
  profileSkills: string[]
}, geminiApiKey?: string): Promise<Compatibility> {
  const allSkills = [...new Set([...input.application.skills, ...input.profileSkills].map(skill => skill.toLowerCase()))]
  const base = deterministicCompatibility(input.post, allSkills)
  if (!geminiApiKey) return base
  const prompt = `You are evaluating a student's application to join a university project team. Be honest and never invent qualifications the student did not mention.

Project: ${input.post.title} (${input.post.category})
Objectives: ${input.post.objectives}
Required skills: ${input.post.requiredSkills.join(', ')}
Desired roles: ${input.post.desiredRoles.join(', ')}

The applicant declares these skills: ${input.application.skills.join(', ')}
Their profile lists these skills: ${input.profileSkills.join(', ') || 'none'}
Intended contribution: ${input.application.contribution}
Experience: ${input.application.experience}
Availability: ${input.application.availability}
Motivation: ${input.application.motivation}

Deterministic check already established: matched required skills = [${base.matchedSkills.join(', ') || 'none'}], extra skills beyond requirements = [${base.complementarySkills.join(', ') || 'none'}].

Answer as JSON with exactly these keys:
- "score": integer 0-100 for overall fit, weighing skill coverage most, then complementary value, then commitment signals. Never reward skills that are not listed above.
- "explanation": at most two honest sentences for the project owner, mentioning concrete matched or missing skills. Never fabricate qualifications or availability.`
  const refined = validateCompatibility(await callGemini(geminiApiKey, prompt, 512), base)
  return refined ?? base
}

// Best-effort post analysis, cached on the post row. Called after post creation; failure is
// silent because explore falls back to deterministic required-skills matching.
export async function ensureProjectAnalysis(db: PoolClient, workspace: string, projectId: string, geminiApiKey?: string) {
  if (!geminiApiKey) return
  const { rows: [post] } = await db.query<{
    title: string; description: string; category: ProjectDraft['category']; objectives: string;
    required_skills: string[]; desired_roles: string[]; ai_analysis: ProjectAnalysis | null
  }>(`select title,description,category,objectives,required_skills,desired_roles,ai_analysis
    from loopswap.project_posts where workspace_id=$1 and id=$2`, [workspace, projectId])
  if (!post || post.ai_analysis) return
  const analysis = await analyzeProject({
    title: post.title, description: post.description, category: post.category, objectives: post.objectives,
    requiredSkills: post.required_skills, desiredRoles: post.desired_roles,
    maxTeamSize: 2, duration: '', availability: '', collaboration: 'either',
  }, geminiApiKey)
  if (!analysis) return
  await db.query(`update loopswap.project_posts set ai_analysis=$3 where workspace_id=$1 and id=$2 and ai_analysis is null`,
    [workspace, projectId, JSON.stringify(analysis)])
}
