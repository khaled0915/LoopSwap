import { useState } from 'react'
import type { ApplicationView, ProjectView } from '../lib/projectContract'
import type { ProjectsConnection } from '../lib/useProjects'
import { AuthorLine } from './AuthorLine'

function CompatibilityBadge({ application }: { application: ApplicationView }) {
  if (!application.compatibility) return null
  const { score, explanation } = application.compatibility
  return <p className="meta compatibility" data-score={score >= 70 ? 'high' : score >= 40 ? 'mid' : 'low'}>
    AI compatibility: {score}/100 — {explanation}</p>
}

function ApplicationCard({ application, connection, projectId }: {
  application: ApplicationView; connection: ProjectsConnection; projectId: string
}) {
  const [busy,setBusy] = useState(false)
  async function decide(type: 'acceptApplication' | 'rejectApplication') {
    if (!connection.writable || busy) return
    setBusy(true)
    await connection.dispatch({ type, projectId, applicantId: application.applicantId })
    setBusy(false)
  }
  return <article className="surface application-card">
    <div className="card-head"><AuthorLine name={application.applicantName} program={application.applicantProgram}
      faculty={application.applicantFaculty} />
      <span className={'tag community-tag status-' + application.status}>{application.status}</span></div>
    <p className="meta">Declared skills: {application.skills.join(', ')}</p>
    {!!application.profileSkills.length && <p className="meta">Profile skills: {application.profileSkills.join(', ')}</p>}
    <CompatibilityBadge application={application} />
    <dl className="application-detail">
      <dt>Contribution</dt><dd>{application.contribution}</dd>
      <dt>Experience</dt><dd>{application.experience}</dd>
      <dt>Availability</dt><dd>{application.availability}</dd>
      <dt>Motivation</dt><dd>{application.motivation}</dd>
    </dl>
    {application.status === 'pending' && <div className="chips">
      <button type="button" disabled={!connection.writable || busy}
        onClick={() => void decide('acceptApplication')}>Accept</button>
      <button type="button" className="secondary" disabled={!connection.writable || busy}
        onClick={() => void decide('rejectApplication')}>Reject</button>
    </div>}
  </article>
}

// The owner dashboard: every application with the applicant's real profile data and the AI
// compatibility verdict. The AI advises; the owner decides.
export function ProjectOwnerReview({ view, connection }: { view: ProjectView; connection: ProjectsConnection }) {
  const pending = view.applications.filter(item => item.status === 'pending')
  const answered = view.applications.filter(item => item.status !== 'pending')
  return <section aria-label="Applications">
    <h2>Applications ({pending.length} waiting)</h2>
    {!view.applications.length && <div className="surface"><p>No applications yet. Share your project with classmates.</p></div>}
    {pending.map(item => <ApplicationCard key={item.applicantId} application={item} connection={connection} projectId={view.id} />)}
    {!!answered.length && <details className="surface">
      <summary>Reviewed applications ({answered.length})</summary>
      {answered.map(item => <ApplicationCard key={item.applicantId} application={item} connection={connection} projectId={view.id} />)}
    </details>}
  </section>
}
