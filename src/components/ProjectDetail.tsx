import { useState } from 'react'
import type { ProjectView } from '../lib/projectContract'
import { exploreLink } from '../lib/navigation'
import type { ProjectsConnection } from '../lib/useProjects'
import { AuthorLine } from './AuthorLine'
import { ProjectApplicationForm } from './ProjectApplicationForm'
import { ProjectOwnerReview } from './ProjectOwnerReview'
import { ProjectTeamSpace } from './ProjectTeamSpace'

function OwnerControls({ view, connection }: { view: ProjectView; connection: ProjectsConnection }) {
  const [busy,setBusy] = useState(false)
  async function setStatus(status: 'open' | 'closed' | 'completed') {
    if (!connection.writable || busy) return
    setBusy(true)
    await connection.dispatch({ type: 'setStatus', projectId: view.id, status })
    setBusy(false)
  }
  if (view.status === 'completed') return <p className="meta">This project is completed. Well done!</p>
  return <div className="chips" role="group" aria-label="Manage project">
    {view.status === 'closed'
      ? <button type="button" disabled={!connection.writable || busy} onClick={() => void setStatus('open')}>Reopen applications</button>
      : <button type="button" className="secondary" disabled={!connection.writable || busy} onClick={() => void setStatus('closed')}>Close applications</button>}
    <button type="button" className="secondary" disabled={!connection.writable || busy} onClick={() => void setStatus('completed')}>Mark completed</button>
  </div>
}

function MyApplication({ view, connection }: { view: ProjectView; connection: ProjectsConnection }) {
  const [busy,setBusy] = useState(false)
  const application = view.myApplication
  if (!application) return null
  const live = application.status === 'pending' || application.status === 'accepted'
  const label = { pending: 'Application sent — waiting for the owner', accepted: 'You are on this team',
    rejected: 'Not selected this time', withdrawn: 'You withdrew this application', removed: 'You were removed from the team' }[application.status]
  return <section className="surface" aria-label="Your application">
    <h2>Your application</h2>
    <p><span className={'tag community-tag status-' + application.status}>{application.status}</span> <span className="meta">{label}</span></p>
    {application.status === 'rejected' && <p>Keep an eye on Explore — new projects arrive regularly, or publish your own.</p>}
    {live && <button type="button" className="secondary" disabled={!connection.writable || busy} onClick={async () => {
      setBusy(true)
      await connection.dispatch({ type: 'withdrawApplication', projectId: view.id })
      setBusy(false)
    }}>{application.status === 'accepted' ? 'Leave the team' : 'Withdraw application'}</button>}
  </section>
}

export function ProjectDetail({ view, connection, viewerId }: {
  view: ProjectView; connection: ProjectsConnection; viewerId: string
}) {
  const own = view.ownerId === viewerId
  const [applying,setApplying] = useState(false)
  return <>
    <section className="surface">
      <div className="card-head"><h2>{view.title}</h2><span className={'tag community-tag status-' + view.status}>
        {view.status.replace('_',' ')}</span></div>
      <AuthorLine name={view.ownerName} program={view.ownerProgram} faculty={view.ownerFaculty} university={view.ownerUniversity} />
      <p className="meta">{view.category} · {view.duration} · {view.collaboration}</p>
      <p>{view.description}</p>
      {!!view.requiredSkills.length && <div className="proj-skill-chips">{view.requiredSkills.map(skill =>
        <span key={skill}>{skill}</span>)}</div>}
      <div className="proj-seats" aria-hidden="true"><span style={{ width: Math.min(100, view.members.length / view.maxTeamSize * 100) + '%' }} /></div>
      <dl className="application-detail">
        <dt>Objectives</dt><dd>{view.objectives}</dd>
        <dt>Required skills</dt><dd>{view.requiredSkills.join(', ')}</dd>
        <dt>Desired roles</dt><dd>{view.desiredRoles.join(', ')}</dd>
        <dt>Availability</dt><dd>{view.availability}</dd>
        <dt>Team</dt><dd>{view.members.length} of {view.maxTeamSize} members{view.openSeats > 0 ? ` — ${view.openSeats} seats open` : ''}</dd>
      </dl>
      {view.fit && !own && !!(view.fit.matchedSkills.length || view.fit.explanation) && <div className="fit-panel">
        {!!view.fit.matchedSkills.length && <p className="meta">Your matching skills: {view.fit.matchedSkills.join(', ')}</p>}
        {!!view.fit.missingSkills.length && <p className="meta">Skills you would need to cover: {view.fit.missingSkills.join(', ')}</p>}
        {view.fit.explanation && <p className="meta">AI read: {view.fit.explanation}</p>}
      </div>}
      {own && <OwnerControls view={view} connection={connection} />}
      {view.canApply && !applying && <button className="action" onClick={() => setApplying(true)}>Apply to join this team</button>}
      {!own && !view.myApplication && !view.canApply && view.status !== 'open' && <p className="meta">
        {view.status === 'team_full' ? 'This team is full.' : 'This project is no longer accepting applications.'}</p>}
    </section>
    {view.canApply && applying && <ProjectApplicationForm connection={connection} projectId={view.id} done={() => setApplying(false)} />}
    {!own && <MyApplication view={view} connection={connection} />}
    {own && <ProjectOwnerReview view={view} connection={connection} />}
    {view.member && <ProjectTeamSpace view={view} connection={connection} viewerId={viewerId} />}
    {!view.member && <p className="meta">The team conversation is private to accepted members.</p>}
    <p><a className="secondary" href={exploreLink('projects')}>Back to projects</a></p>
  </>
}
