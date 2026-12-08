import { describe, expect, it } from 'vitest'
import { defaultDraft, makePost, seed, transition, uuid } from './skillExchange'

function posters() {
  const state = seed()
  const [khaled, rafi, nusrat] = ['Khaled', 'Rafi', 'Nusrat'].map(name => state.profiles.find(p => p.name === name)!)
  return { state, khaled, rafi, nusrat }
}

describe('multi-offer posts', () => {
  it('parses comma-separated offers into a canonical deduplicated list', () => {
    const { khaled } = posters()
    const post = makePost(khaled, { ...defaultDraft, offerSkill: 'COA, OS,coa', needSkill: 'Math4' }, uuid())
    expect(post.offerSkill).toBe('coa')
    expect(post.offerSkills).toEqual(['coa', 'os'])
    const single = makePost(khaled, { ...defaultDraft, offerSkill: 'COA', needSkill: 'Math4' }, uuid())
    expect(single.offerSkills).toBeUndefined()
  })

  it('drops offers identical to the need and never sets the list for one remaining skill', () => {
    const { khaled } = posters()
    const post = makePost(khaled, { ...defaultDraft, offerSkill: 'math4, COA', needSkill: 'Math4' }, uuid())
    expect(post.offerSkill).toBe('coa')
    expect(post.offerSkills).toBeUndefined()
  })

  it('matches through a secondary offer and pins the taught skill', () => {
    const { state, khaled, rafi } = posters()
    // Rafi offers Figma, needs Algorithms (seed). Khaled offers [python, algorithms], needs SQL.
    const multi = makePost(khaled, { ...defaultDraft, offerSkill: 'Python, Algorithms', needSkill: 'SQL' }, uuid())
    expect(multi.offerSkills).toEqual(['python', 'algorithms'])
    const next = transition(state, { type: 'post', post: multi })
    // Direct 2-ring: Khaled needs... wait — Khaled needs SQL, nobody offers sql except Tanvir.
    // Rafi needs algorithms — Khaled offers it; but Khaled needs sql — Rafi offers figma. No direct.
    // Tanvir(seed) offers sql needs python: Khaled offers python -> edges form a ring through python OR algorithms.
    expect(next.rings.length).toBeGreaterThan(0)
    const khaledIntent = next.intents.find(i => i.id === multi.id)!
    expect(khaledIntent.status).toBe('in_ring')
    expect(multi.offerSkills).toContain(khaledIntent.offerSkill)
    void rafi
  })

  it('a multi-offer intent joins at most one ring even when two offers could match', () => {
    const { state, khaled } = posters()
    const multi = makePost(khaled, { ...defaultDraft, offerSkill: 'Python, Algorithms', needSkill: 'SQL' }, uuid())
    const next = transition(state, { type: 'post', post: multi })
    const joined = next.rings.filter(r => r.members.some(m => m.intentId === multi.id))
    expect(joined).toHaveLength(1)
  })

  it('single-offer posts never produce virtual expansion', () => {
    const { state, khaled } = posters()
    const post = makePost(khaled, { ...defaultDraft, offerSkill: 'Python', needSkill: 'SQL' }, uuid())
    const next = transition(state, { type: 'post', post })
    // Direct swap with Tanvir's sql->python seed post forms exactly as before.
    expect(next.rings.some(r => r.members.length === 2 && r.members.some(m => m.intentId === post.id))).toBe(true)
  })
})
