import { findProgram } from './aiubPrograms.js'

// A university is whatever the student says it is. Nothing checks it, so every place that
// shows it to someone else must use selfDeclaredUniversity below.
export const aiubName = 'American International University-Bangladesh'
const aiubForms = new Set(['aiub', 'american international university bangladesh'])

export function canonicalUniversity(input: string): string {
  const name = input.replace(/[\s\u0000-\u001f]+/g, ' ').trim()
  const form = name.toLowerCase().replace(/\(aiub\)/, '').replace(/[-–—,]/g, ' ').replace(/\s+/g, ' ').trim()
  return aiubForms.has(form) ? aiubName : name
}

// Profiles saved before this field existed could only pick a program from the AIUB list,
// so a listed program without a university still means AIUB.
export function declaredUniversity(university?: string | null, program?: string | null): string | null {
  return university || (program && findProgram(program) ? aiubName : null)
}

export function selfDeclaredUniversity(name: string): string {
  return `${name === aiubName ? 'AIUB' : name} (self-declared)`
}
