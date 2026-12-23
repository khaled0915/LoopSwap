import { displayIdentity, identityLine } from '../lib/authorIdentity'
import { initials } from '../lib/profileDetails'

// Compact public academic identity: avatar initials, display name, and program · faculty · university.
// Shows a neutral fallback when a student has not added these yet.
export function AuthorLine({ name, program, faculty, university }: {
  name: string; program?: string | null; faculty?: string | null; university?: string | null
}) {
  const identity = displayIdentity(name, program, faculty, university)
  return <p className="author-row">
    <span className="avatar" aria-hidden="true">{initials(name)}</span>
    <span><strong>{name}</strong><span className="meta">{identityLine(identity)}</span></span>
  </p>
}
