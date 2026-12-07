import { displayIdentity, identityLine } from '../lib/authorIdentity'
import { initials } from '../lib/profileDetails'

// Compact public academic identity: avatar initials, display name, and program · faculty.
// Shows a neutral fallback when a student has not added their program yet.
export function AuthorLine({ name, program, faculty }: {
  name: string; program?: string | null; faculty?: string | null
}) {
  const identity = displayIdentity(name, program, faculty)
  return <p className="author-row">
    <span className="avatar" aria-hidden="true">{initials(name)}</span>
    <span><strong>{name}</strong><span className="meta">{identityLine(identity)}</span></span>
  </p>
}
