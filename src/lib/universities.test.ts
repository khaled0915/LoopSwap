import { expect, it } from 'vitest'
import { displayIdentity, identityLine, shortIdentityLine } from './authorIdentity'
import { aiubName, canonicalUniversity, declaredUniversity } from './universities'

it('recognises AIUB in its common spellings and leaves other names alone', () => {
  for (const name of ['AIUB',' aiub ','American International University-Bangladesh','American International University–Bangladesh (AIUB)',
    'american  international university, bangladesh']) expect(canonicalUniversity(name),name).toBe(aiubName)
  expect(canonicalUniversity('  BRAC \n University ')).toBe('BRAC University')
  expect(canonicalUniversity('American International University')).toBe('American International University')
  expect(canonicalUniversity('')).toBe('')
})

it('reads older profiles with an AIUB program as AIUB, and nothing else', () => {
  expect(declaredUniversity('', 'BA in English')).toBe(aiubName)
  expect(declaredUniversity('University of Dhaka', 'BA in English')).toBe('University of Dhaka')
  expect(declaredUniversity('', 'Unlisted program')).toBeNull()
  expect(declaredUniversity(undefined, null)).toBeNull()
})

it('always marks the university as self-declared', () => {
  const visitor = displayIdentity('Sam','Physics','','BRAC University')
  expect(identityLine(visitor)).toBe('Physics · BRAC University (self-declared)')
  const older = displayIdentity('Ana','BSc in Computer Science and Engineering','Faculty of Science and Technology',null)
  expect(identityLine(older)).toBe('CSE · Faculty of Science and Technology · AIUB (self-declared)')
  expect(shortIdentityLine(older)).toBe('CSE · AIUB (self-declared)')
  expect(shortIdentityLine(displayIdentity('Lee',null,null,null))).toBe('Student')
  expect(shortIdentityLine(displayIdentity('Khaled'))).toBe('CSE · AIUB (self-declared)')
})
