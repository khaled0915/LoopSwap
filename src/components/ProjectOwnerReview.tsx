import { useState } from 'react'
import type { ApplicationView, ProjectView } from '../lib/projectContract'
import type { ProjectsConnection } from '../lib/useProjects'
import { AuthorLine } from './AuthorLine'

function CompatibilityBadge({ application }: { application: ApplicationView }) {
  if (!application.compatibility) return null
  const { score, explanation } = application.compatibility
  return <>
    <span className="match-badge" data-score={score >= 70 ? 'high' : score >= 40 ? 'mid' : 'low'}>{score}% match</span>
    <span className="meta compatibility">{explanation}</span>
  </>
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
    <div className="applicant-head">
      <span className="applicant-id" style={{flex:1,minWidth:0}}><AuthorLine name={application.applicantName} program={application.applicantProgram}
        faculty={application.applicantFaculty} university={application.applicantUniversity} /></span>
      <CompatibilityBadge application={application} />
      <span className={'tag community-tag status-' + application.status}>{application.status}</span>
    </div>
    {!!application.skills.length && <div className="proj-skill-chips">{application.skills.map(skill => <span key={skill}>{skill}</span>)}</div>}
    {!!application.profileSkills.length && <p className="meta">Profile skills: {application.profileSkills.join(', ')}</p>}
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
    {!!view.applications.length && view.applications.some(item => item.compatibility) && <div className="copilot-rank-strip">
      <span className="copilot-rank-icon" aria-hidden="true">✦</span>
      <p><strong>Jarvis compatibility.</strong> Scores compare each applicant’s skills with what your project needs.
        They’re advisory — you decide.</p>
    </div>}
    <h2>Applications ({pending.length} waiting)</h2>
    {!view.applications.length && <div className="surface"><p>No applications yet. Share your project with classmates.</p></div>}
    {pending.map(item => <ApplicationCard key={item.applicantId} application={item} connection={connection} projectId={view.id} />)}
    {!!answered.length && <details className="surface">
      <summary>Reviewed applications ({answered.length})</summary>
      {answered.map(item => <ApplicationCard key={item.applicantId} application={item} connection={connection} projectId={view.id} />)}
    </details>}
  </section>
}
