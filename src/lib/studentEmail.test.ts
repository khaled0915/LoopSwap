import { expect, it } from 'vitest'
import { isStudentEmail, normalizeEmail } from './studentEmail'

it('accepts AIUB student addresses regardless of case and surrounding whitespace', () => {
  expect(isStudentEmail('25-12345-1@student.aiub.edu')).toBe(true)
  expect(isStudentEmail('25-12345-1@STUDENT.AIUB.EDU')).toBe(true)
  expect(isStudentEmail('  25-12345-1@Student.Aiub.Edu \n')).toBe(true)
})

it('rejects external, look-alike, and malformed addresses', () => {
  for (const email of ['student@campus.example', 'khaled@loopswap.example', 'faculty@aiub.edu',
    'x@sub.student.aiub.edu', 'x@student.aiub.edu.example.com', 'x@student-aiub.edu', 'a b@student.aiub.edu',
    'a@b@student.aiub.edu', '@student.aiub.edu', '', undefined, null]) {
    expect(isStudentEmail(email),String(email)).toBe(false)
  }
})

it('normalizes addresses the same way Supabase Auth stores them', () => {
  expect(normalizeEmail('  25-12345-1@Student.AIUB.edu ')).toBe('25-12345-1@student.aiub.edu')
  expect(normalizeEmail(undefined)).toBe('')
})
