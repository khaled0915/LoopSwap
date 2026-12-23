// Safe public academic identity for post authors. Only display name, program, faculty and the
// self-declared university are ever exposed — never email, student ID, batch or other private data.
import { programLabel } from './aiubPrograms.js'
import { aiubName, declaredUniversity, selfDeclaredUniversity } from './universities.js'

export type AuthorIdentity = {
  program: string | null
  faculty: string | null
  university: string | null
}

export const emptyIdentity: AuthorIdentity = { program: null, faculty: null, university: null }

function line(parts: (string | null)[]): string {
  return parts.filter(Boolean).join(' · ') || 'Student'
}

const university = (identity: AuthorIdentity) => identity.university && selfDeclaredUniversity(identity.university)

export function identityLine(identity: AuthorIdentity): string {
  return line([identity.program, identity.faculty, university(identity)])
}

// For compact cards that have no room for the faculty.
export function shortIdentityLine(identity: AuthorIdentity): string {
  return line([identity.program, university(identity)])
}

// Demo personas are deliberately spread across faculties so judges can see
// cross-department interaction in the guest demo and showcase sandbox.
export const personaIdentity: Record<string, AuthorIdentity> = {
  Khaled: { program: 'CSE', faculty: 'Faculty of Science and Technology', university: aiubName },
  Rafi: { program: 'BBA', faculty: 'Faculty of Business Administration', university: aiubName },
  Nusrat: { program: 'English (BA)', faculty: 'Faculty of Arts and Social Sciences', university: aiubName },
  Tanvir: { program: 'EEE', faculty: 'Faculty of Engineering', university: aiubName },
}

export function personaIdentityFor(name: string): AuthorIdentity {
  return personaIdentity[name] ?? emptyIdentity
}

// Resolves the public identity line for any author. Guests and demo personas carry no stored
// profile details, so their identity comes from the persona map; real students use the
// details resolved server-side from their profile, shortened for card display.
export function displayIdentity(name: string, program?: string | null, faculty?: string | null,
  declared?: string | null): AuthorIdentity {
  if (program === undefined) return personaIdentityFor(name)
  return { program: program ? programLabel(program) : null, faculty: faculty || null,
    university: declaredUniversity(declared, program) }
}
