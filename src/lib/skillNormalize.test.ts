import { describe, expect, it } from 'vitest'
import { canonicalSkill } from './skillNormalize'
import { makePost } from './skillExchange'
import { findSwapRings, availableIntents, type SwapIntent } from './cycleEngine'

describe('canonicalSkill', () => {
  it('ignores case', () => {
    expect(canonicalSkill('Python')).toBe(canonicalSkill('python'))
    expect(canonicalSkill('PYTHON')).toBe('python')
  })
  it('trims and collapses inner whitespace', () => {
    expect(canonicalSkill('  machine   learning  ')).toBe('machine learning')
    expect(canonicalSkill('data\tstructure')).toBe('data structure')
  })
  it('maps curated lexical aliases', () => {
    expect(canonicalSkill('ReactJS')).toBe('react')
    expect(canonicalSkill('react.js')).toBe('react')
    expect(canonicalSkill('py')).toBe('python')
    expect(canonicalSkill('MS Excel')).toBe('excel')
    expect(canonicalSkill('OOP1')).toBe('oop 1')
    expect(canonicalSkill('cpp')).toBe('c++')
  })
  it('leaves unknown skills untouched beyond normalization', () => {
    expect(canonicalSkill('Underwater Basket Weaving')).toBe('underwater basket weaving')
  })
  it('does not invent semantic matches', () => {
    expect(canonicalSkill('database queries')).not.toBe('sql')
    expect(canonicalSkill('containerization')).not.toBe('docker')
  })
})

describe('makePost canonicalization', () => {
  const profile = { id: 'u1', name: 'Tester' }
  it('canonicalizes both offer and need so differently-cased posts match', () => {
    const a = makePost(profile, { offerSkill: 'ReactJS', needSkill: 'Python' } as never, 'id1')
    const b = makePost(profile, { offerSkill: 'react', needSkill: 'py' } as never, 'id2')
    expect(a.offerSkill).toBe(b.offerSkill)
    expect(a.needSkill).toBe(b.needSkill)
  })
})

describe('variant spellings close rings through the real server path', () => {
  const draft = { courseCode: '', durationMins: 30 as const, slot: 'Online Evening', campusSpot: 'Online', kind: 'Micro-Help' as const }
  function post(userId: string, offerSkill: string, needSkill: string, id: string): SwapIntent {
    return makePost({ id: userId, name: userId }, { ...draft, offerSkill, needSkill }, id)
  }
  it('ReactJS vs react + PYTHON vs python close a direct ring', () => {
    const intents = [
      post('khaled', 'ReactJS', 'python', 'a1'),
      post('rafi', 'PYTHON', 'react', 'b2'),
    ]
    const report = findSwapRings(availableIntents(intents))
    expect(report.rings).toHaveLength(1)
    expect(report.rings[0].intentIds.sort()).toEqual(['a1','b2'])
  })
  it('whitespace and alias variants close a 3-way ring', () => {
    const intents = [
      post('khaled', 'py', 'sql', 'a1'),
      post('rafi', '  SQL  ', 'MS Excel', 'b2'),
      post('nusrat', 'ms   excel', 'Python', 'c3'),
    ]
    const report = findSwapRings(availableIntents(intents))
    expect(report.rings).toHaveLength(1)
    expect(report.rings[0].intentIds).toHaveLength(3)
  })
  it('genuinely different skills still do not match', () => {
    const intents = [
      post('khaled', 'python', 'cooking', 'a1'),
      post('rafi', 'carpentry', 'python', 'b2'),
    ]
    expect(findSwapRings(availableIntents(intents)).rings).toHaveLength(0)
  })
})
