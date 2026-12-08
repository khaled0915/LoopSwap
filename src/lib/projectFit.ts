import type { ApplicationDraft, Compatibility, ProjectDraft } from './projectContract.js'

// Deterministic skill fit, shared by the server, the AI fallback path, and the guest demo.
// Normalization mirrors the rest of the app: lowercase, trimmed, punctuation-insensitive.
export function normalizeSkill(skill: string) {
  return skill.toLowerCase().replace(/[^a-z0-9+#]/g,' ').replace(/\s+/g,' ').trim()
}

function index(skills: string[]) {
  return new Map(skills.map(skill => [normalizeSkill(skill),skill]))
}

function sameSkill(a: string, b: string) {
  const left = normalizeSkill(a)
  const right = normalizeSkill(b)
  return left === right || (left.length > 3 && right.includes(left)) || (right.length > 3 && left.includes(right))
}

export function matchedSkills(required: string[], offered: string[]) {
  return required.filter(need => offered.some(skill => sameSkill(need,skill)))
}

export function missingSkills(required: string[], offered: string[]) {
  return required.filter(need => !offered.some(skill => sameSkill(need,skill)))
}

// What an applicant brings beyond the exact requirements — the deterministic half of
// "complementary skills". The AI layer refines this semantically; here it is simply the
// honest set difference, never inflated.
export function complementarySkills(required: string[], offered: string[]) {
  return offered.filter(skill => !required.some(need => sameSkill(need,skill)))
}

// The applicant's effective skill set is what they declared on the application plus what
// their profile already carries — both are student-provided, so nothing is fabricated.
export function applicantSkills(application: Pick<ApplicationDraft,'skills'>, profileSkills: string[]) {
  const seen = index([...application.skills,...profileSkills])
  return [...seen.values()]
}

export function deterministicCompatibility(post: Pick<ProjectDraft,'requiredSkills'>, skills: string[]): Compatibility {
  const matched = matchedSkills(post.requiredSkills,skills)
  const missing = missingSkills(post.requiredSkills,skills)
  const complementary = complementarySkills(post.requiredSkills,skills)
  const coverage = post.requiredSkills.length ? matched.length / post.requiredSkills.length : 0
  const breadth = Math.min(complementary.length,3) * 5
  const score = Math.round(Math.min(95,coverage * 80 + breadth + (matched.length ? 5 : 0)))
  const explanation = matched.length
    ? `Covers ${matched.length} of ${post.requiredSkills.length} required skills (${matched.join(', ')})` +
      (missing.length ? `; missing ${missing.join(', ')}` : '') +
      (complementary.length ? `; also brings ${complementary.slice(0,3).join(', ')}` : '') + '.'
    : 'No overlap with the required skills yet — review their experience and motivation.'
  return { score, explanation, matchedSkills: matched, complementarySkills: complementary }
}
