import { describe, expect, it } from 'vitest'
import { copilotReply, detectIntent, type CopilotDigest } from './assistantBrain'

const digest: CopilotDigest = {
  student: { skills: ['python','machine learning'], program: 'CSE', faculty: 'FST' },
  activity: { exchanges: 1, helpRequests: 0, projectsOwned: 1, applications: 0, teams: 1 },
  projects: [
    { id: 'p1', title: 'Hackathon navigation app', category: 'Hackathon', requiredSkills: ['python','react'], seatsOpen: 2, overlap: 1 },
    { id: 'p2', title: 'Bangla NLP corpus research', category: 'Research', requiredSkills: ['machine learning','writing'], seatsOpen: 1, overlap: 1 },
  ],
  community: [{ id: 'c1', title: 'Best resources for machine learning?', kind: 'question', replies: 4 }],
  exchangePosts: [{ id: 'e1', name: 'Rafi', teaches: ['python','excel'], learns: ['react'], overlap: 1 }],
  helpRequests: [{ id: 'h1', topic: 'calculus', courseCode: 'MAT101', compensation: 'free' }],
}

describe('detectIntent', () => {
  it('routes compose, guide, discover and bare topics', () => {
    expect(detectIntent('help me write a project post')).toBe('compose')
    expect(detectIntent('how does quick help work')).toBe('guide')
    expect(detectIntent('find me a hackathon team')).toBe('discover')
    expect(detectIntent('calculus help')).toBe('discover')
  })
})

describe('copilot discovery', () => {
  it('finds matching projects with real refs and honest overlap notes', () => {
    const reply = copilotReply(digest,'find hackathon teams')
    expect(reply.refs.some(ref => ref.kind === 'project' && ref.id === 'p1')).toBe(true)
    expect(reply.refs[0].href).toBe('#explore/projects/p1')
    expect(reply.body).toContain('Hackathon navigation app')
    expect(reply.body).toContain('overlap')
  })

  it('surfaces community threads, exchange posts and public help requests', () => {
    const reply = copilotReply(digest,'machine learning')
    expect(reply.refs.some(ref => ref.id === 'c1')).toBe(true)
    const calculus = copilotReply(digest,'who can help with calculus')
    expect(calculus.refs.some(ref => ref.id === 'h1')).toBe(true)
  })

  it('never fabricates: empty matches produce no refs', () => {
    const reply = copilotReply({ ...digest, projects: [], community: [], exchangePosts: [], helpRequests: [] },'find quantum computing')
    expect(reply.refs).toEqual([])
    expect(reply.body).toContain('Nothing on campus')
  })
})

describe('copilot compose', () => {
  it('drafts project posts using only real profile skills', () => {
    const reply = copilotReply(digest,'help me write a project post about a campus food app')
    expect(reply.draft?.service).toBe('projects')
    expect(reply.draft?.text).toContain('python')
    expect(reply.draft?.text).not.toContain('excel')
    expect(reply.draft?.text.toLowerCase()).toContain('campus food app')
    expect(reply.refs[0].href).toBe('#create/projects')
  })

  it('routes quick help and skill exchange drafts to the right service', () => {
    expect(copilotReply(digest,'write a quick help request about integration').draft?.service).toBe('quick-help')
    expect(copilotReply(digest,'draft a skill exchange post').draft?.service).toBe('exchange')
    expect(copilotReply(digest,'compose a community question').draft?.service).toBe('community')
  })
})

describe('copilot guide', () => {
  it('explains services with deep links', () => {
    const reply = copilotReply(digest,'how does quick help work')
    expect(reply.body).toContain('priority order')
    expect(reply.refs[0].href).toBe('#create/quick-help')
  })

  it('personalizes with real activity counts', () => {
    const reply = copilotReply(digest,'what can you do')
    expect(reply.body).toContain('1 project you own')
    expect(reply.body).toContain('1 team membership')
  })
})
