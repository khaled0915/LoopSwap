import { describe, expect, it } from 'vitest'
import { validateAnalysis } from './aiHelperMatch'

const labels = new Map([['A','helper-a'],['B','helper-b']])

describe('validateAnalysis', () => {
  it('accepts a well-formed Gemini response and maps labels to helper IDs', () => {
    const result = validateAnalysis({
      understanding: { mainSubject: 'Database Management', mainTopic: 'SQL Joins',
        relatedSkills: ['SQL','Relational Databases'], relatedConcepts: ['Table relationships'], searchTerms: ['LEFT JOIN'] },
      verdicts: {
        A: { relevant: true, explanation: 'Declared SQL and relational databases, closely matching this request.' },
        B: { relevant: false, explanation: 'Declared topics cover accounting, unrelated to this request.' },
      },
    }, labels)
    expect(result).not.toBeNull()
    expect(result!.understanding.mainSubject).toBe('Database Management')
    expect(result!.verdicts['helper-a'].relevant).toBe(true)
    expect(result!.verdicts['helper-b'].relevant).toBe(false)
    expect(result!.verdicts['helper-a'].explanation).toContain('SQL')
  })

  it('rejects malformed or non-object output', () => {
    expect(validateAnalysis(null, labels)).toBeNull()
    expect(validateAnalysis('text', labels)).toBeNull()
    expect(validateAnalysis(42, labels)).toBeNull()
  })

  it('treats missing relevance as not relevant and caps field sizes', () => {
    const result = validateAnalysis({
      understanding: { mainSubject: 'x'.repeat(200), relatedSkills: Array.from({ length: 30 }, () => 'skill') },
      verdicts: { A: { explanation: 'no relevant field' } },
    }, labels)
    expect(result!.understanding.mainSubject).toHaveLength(80)
    expect(result!.understanding.relatedSkills.length).toBeLessThanOrEqual(8)
    expect(result!.verdicts['helper-a'].relevant).toBe(false)
  })

  it('ignores verdicts for unknown labels and never invents candidates', () => {
    const result = validateAnalysis({
      verdicts: { Z: { relevant: true, explanation: 'injected label' } },
    }, labels)
    expect(Object.keys(result!.verdicts)).toEqual([])
  })

  it('drops non-string array entries from the understanding', () => {
    const result = validateAnalysis({
      understanding: { relatedSkills: ['SQL',42,null,'Excel'], relatedConcepts: 'not-an-array' },
      verdicts: {},
    }, labels)
    expect(result!.understanding.relatedSkills).toEqual(['SQL','Excel'])
    expect(result!.understanding.relatedConcepts).toEqual([])
  })
})
