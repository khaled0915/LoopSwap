// LoopSwap AI Copilot — deterministic brain, shared by the server, tests and the guest demo.
// Reasons over a digest of REAL platform data; never invents opportunities.
// Gemini (server-only) can polish the prose, but the facts, links and drafts come from here.

import { createLink, exploreLink } from './navigation.js'
import type { AssistantDraft, AssistantRef } from './assistantContract.js'

export type CopilotDigest = {
  student: { skills: string[]; program: string; faculty: string }
  activity: { exchanges: number; helpRequests: number; projectsOwned: number; applications: number; teams: number }
  projects: { id: string; title: string; category: string; requiredSkills: string[]; seatsOpen: number; overlap: number }[]
  community: { id: string; title: string; kind: string; replies: number }[]
  exchangePosts: { id: string; name: string; teaches: string[]; learns: string[]; overlap: number }[]
  helpRequests: { id: string; topic: string; courseCode: string; compensation: string }[]
}

export type CopilotReply = {
  body: string
  refs: AssistantRef[]
  draft?: AssistantDraft
}

export type CopilotIntent = 'compose' | 'discover' | 'guide' | 'chat'

const composeWords = /\b(write|draft|compose|improve|rewrite|polish|wording|describe)\b/i
const discoverWords = /\b(find|search|looking|who can|anyone|available|teammate|team|join|match|recommend|show me)\b/i
const guideWords = /\b(how do|how does|how to|what is|what can you|explain|where do|steps|use this|works)\b/i

export function detectIntent(message: string): CopilotIntent {
  if (composeWords.test(message)) return 'compose'
  if (guideWords.test(message)) return 'guide'
  if (discoverWords.test(message)) return 'discover'
  // A bare topic ("help with calculus", "hackathon team") is a discovery request.
  return message.trim().split(/\s+/).length <= 8 ? 'discover' : 'chat'
}

function keywords(message: string, skills: string[]): string[] {
  const stop = new Set(['help','with','find','write','need','want','looking','for','the','and','can','who','me','about','post','draft','compose','how','does','what','where','when','anyone','someone','join','team','teammate','project','please','make','create','improve','this','that','have','from','into','them'])
  const words = message.toLowerCase().replace(/[^a-z0-9+#.\s]/g,' ').split(/\s+/)
    .filter(word => word.length > 2 && !stop.has(word))
  const matched = skills.filter(skill => message.toLowerCase().includes(skill.toLowerCase()))
  return [...new Set([...matched, ...words])].slice(0,6)
}

function scoreText(haystack: string[], terms: string[]): number {
  const text = haystack.join(' ').toLowerCase()
  return terms.reduce((score,term) => score + (text.includes(term.toLowerCase()) ? 1 : 0), 0)
}

export function projectRef(post: { id: string; title: string }): AssistantRef {
  return { kind: 'project', id: post.id, label: post.title, href: exploreLink('projects',post.id) }
}

function extractSubject(message: string): string {
  const about = message.match(/(?:about|on|for)\s+(?:a|an|the|my)?\s*(.+)$/i)
  const subject = (about?.[1] ?? '').replace(/[.?!]+$/,'').trim()
  return subject.length >= 4 && subject.length <= 120 ? subject : ''
}

function overlapNote(overlap: number): string {
  return overlap >= 2 ? 'strong overlap with your skills' : overlap === 1 ? 'some overlap with your skills' : 'different skills from yours — a complementary fit'
}

// ---------- discovery ----------

export function discover(digest: CopilotDigest, message: string): CopilotReply {
  const terms = keywords(message, digest.student.skills)
  const projects = digest.projects
    .map(post => ({ post, score: post.overlap * 2 + scoreText([post.title,post.category,...post.requiredSkills],terms) }))
    .filter(entry => entry.score > 0)
    .sort((a,b) => b.score - a.score).slice(0,3)
  const community = digest.community
    .map(post => ({ post, score: scoreText([post.title],terms) }))
    .filter(entry => entry.score > 0)
    .sort((a,b) => b.score - a.score).slice(0,2)
  const posts = digest.exchangePosts
    .map(post => ({ post, score: scoreText([...post.teaches,...post.learns],terms) + post.overlap }))
    .filter(entry => entry.score > 0)
    .sort((a,b) => b.score - a.score).slice(0,2)
  const help = digest.helpRequests
    .map(request => ({ request, score: scoreText([request.topic,request.courseCode],terms) }))
    .filter(entry => entry.score > 0).slice(0,2)

  const refs: AssistantRef[] = [
    ...projects.map(entry => projectRef(entry.post)),
    ...posts.map(entry => ({ kind: 'exchange' as const, id: entry.post.id, label: `${entry.post.name} — teaches ${entry.post.teaches.slice(0,2).join(', ')}`, href: exploreLink('exchange') })),
    ...community.map(entry => ({ kind: 'community' as const, id: entry.post.id, label: entry.post.title, href: exploreLink('community',entry.post.id) })),
    ...help.map(entry => ({ kind: 'quick-help' as const, id: entry.request.id, label: `Quick help: ${entry.request.topic}`, href: exploreLink('quick-help',entry.request.id) })),
  ]

  if (!refs.length) {
    const skillsHint = digest.student.skills.length
      ? `Nothing on campus matches that right now. Given your skills (${digest.student.skills.slice(0,3).join(', ')}), you could post in Skill Exchange or Quick Help and let others find you — or ask me to draft the post.`
      : 'Nothing on campus matches that right now. Add skills to your profile so I can match you better, or post what you need — I can draft it for you.'
    return { body: skillsHint, refs: [] }
  }

  const lines: string[] = []
  if (projects.length) lines.push(...projects.map(entry => `- **${entry.post.title}** (${entry.post.category}) — ${entry.post.seatsOpen} seat${entry.post.seatsOpen === 1 ? '' : 's'} open, ${overlapNote(entry.post.overlap)}`))
  if (posts.length) lines.push(...posts.map(entry => `- **${entry.post.name}** teaches ${entry.post.teaches.slice(0,3).join(', ')} in Skill Exchange`))
  if (community.length) lines.push(...community.map(entry => `- “${entry.post.title}” on the Community board (${entry.post.replies} repl${entry.post.replies === 1 ? 'y' : 'ies'})`))
  if (help.length) lines.push(...help.map(entry => `- Quick help request on **${entry.request.topic}** (${entry.request.compensation === 'free' ? 'volunteer' : 'paid'}) — open for community offers`))
  const tail = projects.length
    ? '\n\nTap a link to open it. Want me to draft an application or a post? Just say the word.'
    : '\n\nTap a link to take a look, or ask me to draft your own post.'
  return { body: 'Here is what I found on campus:\n' + lines.join('\n') + tail, refs }
}

// ---------- compose ----------

function composeProject(digest: CopilotDigest, subject: string): AssistantDraft {
  const skills = digest.student.skills.slice(0,4)
  const skillLine = skills.length ? skills.join(', ') : 'your key skills'
  const topic = subject || 'your idea'
  return { service: 'projects', label: 'Project post draft', text:
`Title: ${topic.charAt(0).toUpperCase() + topic.slice(1)}

Description: We are building ${topic} and looking for teammates at AIUB. The project aims to ship a working version this term, with clear roles for everyone involved.

Objectives: define scope in week one, build iteratively, and demo at the end.

Required skills: ${skillLine}

Why you fit as the owner: your profile already lists ${skillLine} — mention them in the post so the AI matching works in your favour.` }
}

function composeQuickHelp(subject: string): AssistantDraft {
  const topic = subject || 'the topic'
  return { service: 'quick-help', label: 'Quick help request draft', text:
`Topic: ${topic}

What I need help with: I am stuck on the core concepts of ${topic} and want a focused session. Specifically, I would like someone to walk me through the fundamentals and one or two worked examples, then check my understanding.

When: pick a time window you can actually make — helpers see this before accepting.

Tip: after posting, you choose helpers in priority order from the AI-matched list. Only the first is notified, so pick genuinely.` }
}

function composeExchange(digest: CopilotDigest, subject: string): AssistantDraft {
  const skills = digest.student.skills.slice(0,3)
  const teach = skills.length ? skills.join(', ') : 'the skills you can teach'
  return { service: 'exchange', label: 'Skill exchange draft', text:
`I can teach: ${teach}

I want to learn: ${subject || 'what you want to learn'}

A good swap ring pairs what you confidently teach with what you honestly need — the matching engine only completes rings when everyone both gives and receives, so fill both sides genuinely.` }
}

function composeCommunity(subject: string): AssistantDraft {
  const topic = subject || 'your topic'
  return { service: 'community', label: 'Community post draft', text:
`Title: ${topic.charAt(0).toUpperCase() + topic.slice(1)}

Body: Share what you have tried or what you are comparing — concrete questions get answers at AIUB, open-ended ones get silence. End with the one specific thing you want replies to answer.` }
}

export function compose(digest: CopilotDigest, message: string): CopilotReply {
  const lower = message.toLowerCase()
  const subject = extractSubject(message)
  let service: AssistantDraft['service'] = 'projects'
  if (/quick help|help request|request help|tutor/.test(lower)) service = 'quick-help'
  else if (/skill exchange|swap|teach/.test(lower)) service = 'exchange'
  else if (/community|discussion|question|board/.test(lower)) service = 'community'

  const draft = service === 'projects' ? composeProject(digest,subject)
    : service === 'quick-help' ? composeQuickHelp(subject)
    : service === 'exchange' ? composeExchange(digest,subject)
    : composeCommunity(subject)

  const label = service === 'quick-help' ? 'Quick Help' : service === 'exchange' ? 'Skill Exchange' : service === 'community' ? 'Community' : 'Projects'
  const kind = service === 'projects' ? 'project' : service
  const refs: AssistantRef[] = [{ kind, id: 'create', label: `Open the ${label} form`, href: createLink(service) }]
  return { body: 'Here is a draft built on your real profile — edit it before posting, it should sound like you. Copy it into the form:', refs, draft }
}

// ---------- guide ----------

export function guide(digest: CopilotDigest, message: string): CopilotReply {
  const lower = message.toLowerCase()
  if (/quick help|helper|tutor/.test(lower)) return {
    body: '**Quick Help** works in two lanes:\n1. Post a request, then pick helpers in priority order — only the first is notified. If they pass, it forwards automatically.\n2. If no registered helper matches, your request goes public and any student can send an offer — volunteer or paid.\nYou always confirm before a session starts.',
    refs: [{ kind: 'quick-help', id: 'create', label: 'Post a Quick Help request', href: createLink('quick-help') }],
  }
  if (/project|team|hackathon/.test(lower)) return {
    body: '**Project Partner Finder**: post your idea with required skills and team size, or browse and apply to others. Owners review applications with AI compatibility scores; accepted members unlock a private team chat. Teams close automatically when full.',
    refs: [{ kind: 'project', id: 'explore', label: 'Browse projects', href: exploreLink('projects') }],
  }
  if (/exchange|swap|ring/.test(lower)) return {
    body: '**Skill Exchange** matches you into swap rings — everyone teaches something and learns something, so no money and no one-sided favours. Post what you can teach and what you want to learn; the engine completes the ring.',
    refs: [{ kind: 'exchange', id: 'create', label: 'Post in Skill Exchange', href: createLink('exchange') }],
  }
  if (/community|board|discuss/.test(lower)) return {
    body: 'The **Community board** is for questions, discussions and resources across campus. If a thread turns into real help needed, it can prefill a Quick Help request directly.',
    refs: [{ kind: 'community', id: 'explore', label: 'Open the Community board', href: exploreLink('community') }],
  }
  const { exchanges, projectsOwned, applications, teams } = digest.activity
  const personal = exchanges + projectsOwned + applications + teams > 0
    ? `\n\nRight now you have ${exchanges} exchange post${exchanges === 1 ? '' : 's'}, ${projectsOwned} project${projectsOwned === 1 ? '' : 's'} you own, ${applications} application${applications === 1 ? '' : 's'} and ${teams} team membership${teams === 1 ? '' : 's'} — ask me about any of them.`
    : '\n\nYou have not started anything yet — tell me what you are into and I will point you at the right service.'
  return { body: 'I am the LoopSwap copilot. I can **find** things on campus (projects, swaps, helpers, discussions), **draft** posts and applications from your real profile, and **explain** how anything works.' + personal, refs: [] }
}

// ---------- entry point ----------

export function copilotReply(digest: CopilotDigest, message: string): CopilotReply {
  const intent = detectIntent(message)
  if (intent === 'compose') return compose(digest,message)
  if (intent === 'guide') return guide(digest,message)
  if (intent === 'discover') {
    const found = discover(digest,message)
    if (found.refs.length) return found
    // Discovery missed — fall through to guidance so the reply is still useful.
    const guidance = guide(digest,message)
    return { body: found.body + '\n\n' + guidance.body, refs: guidance.refs }
  }
  return guide(digest,message)
}

export const defaultSuggestions = [
  'Find hackathon teams that match my skills',
  'Help me write a project post',
  'Who can help me with calculus?',
  'How does Quick Help work?',
]
