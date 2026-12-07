// Safe public academic identity for post authors. Only display name, program and faculty
// are ever exposed — never email, student ID, batch or other private profile data.
import { programLabel } from './aiubPrograms.js'

export type AuthorIdentity = {
  program: string | null
  faculty: string | null
}

export const emptyIdentity: AuthorIdentity = { program: null, faculty: null }

export function identityLine(identity?: AuthorIdentity | null): string {
  if (!identity?.program) return 'AIUB student'
  return identity.faculty ? `${identity.program} · ${identity.faculty}` : identity.program
}

// Demo personas are deliberately spread across faculties so judges can see
// cross-department interaction in the guest demo and showcase sandbox.
export const personaIdentity: Record<string, AuthorIdentity> = {
  Khaled: { program: 'CSE', faculty: 'Faculty of Science and Technology' },
  Rafi: { program: 'BBA', faculty: 'Faculty of Business Administration' },
  Nusrat: { program: 'English (BA)', faculty: 'Faculty of Arts and Social Sciences' },
  Tanvir: { program: 'EEE', faculty: 'Faculty of Engineering' },
}

export function personaIdentityFor(name: string): AuthorIdentity {
  return personaIdentity[name] ?? emptyIdentity
}

// Resolves the public identity line for any author. Guests and demo personas carry no stored
// profile details, so their identity comes from the persona map; real students use the
// program and faculty resolved server-side from their profile, shortened for card display.
export function displayIdentity(name: string, program?: string | null, faculty?: string | null): AuthorIdentity {
  if (program === undefined) return personaIdentityFor(name)
  return { program: program ? programLabel(program) : null, faculty: faculty ?? null }
}
