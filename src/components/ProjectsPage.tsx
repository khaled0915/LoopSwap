import { X } from 'lucide-react'
import type { ProjectView } from '../lib/projectContract'
import { exploreLink, type ProjectSection } from '../lib/navigation'
import type { ProjectsConnection } from '../lib/useProjects'
import { LoadingScreen } from './DemoFeedback'
import { ProjectDetail } from './ProjectDetail'
import { ProjectPostForm } from './ProjectPostForm'
import { ExploreProjects, ProjectCard } from './ProjectsExplore'

export function ProjectsFeedback({ connection }: { connection: ProjectsConnection }) {
  return <>
    {connection.readError && <section className="notice" role="alert">
      <h2>Couldn’t load Project Partner Finder</h2><p>{connection.readError}</p>
      <button className="secondary" onClick={connection.retry}>Reconnect Project Partner Finder</button>
    </section>}
    {connection.error && <div className="error-toast"><p role="alert">{connection.error}</p>
      <button aria-label="Dismiss project error" onClick={connection.dismiss}><X size={18} /></button>
    </div>}
  </>
}

function ActivityProjects({ projects, section, viewerId }: {
  projects: ProjectView[]; section: ProjectSection; viewerId: string
}) {
  const owned = projects.filter(view => view.ownerId === viewerId)
  const applied = projects.filter(view => view.ownerId !== viewerId && view.myApplication)
  const teams = projects.filter(view => view.member)
  if (section === 'applications') {
    return <section aria-label="My applications">
      <h2>My applications ({applied.length})</h2>
      {applied.map(view => <ProjectCard key={view.id} view={view}
        activity={`Your application: ${view.myApplication?.status}`} />)}
      {!applied.length && <div className="surface"><h2>No applications yet</h2>
        <p>Browse open projects and apply to join a team.</p></div>}
    </section>
  }
  if (section === 'teams') {
    return <section aria-label="My teams">
      <h2>My teams ({teams.length})</h2>
      {teams.map(view => <ProjectCard key={view.id} view={view}
        activity={view.ownerId === viewerId ? 'You own this project' : 'You are a team member'}
        actionLabel={view.ownerId === viewerId ? 'Manage project' : undefined} />)}
      {!teams.length && <div className="surface"><h2>No teams yet</h2>
        <p>Accepted applications and projects you own appear here.</p></div>}
    </section>
  }
  return <section aria-label="My projects">
    <h2>My projects ({owned.length})</h2>
    {owned.map(view => {
      const waiting = view.applications.filter(item => item.status === 'pending').length
      return <ProjectCard key={view.id} view={view}
        activity={waiting ? `${waiting} application${waiting === 1 ? '' : 's'} waiting for review` : 'No applications waiting'}
        actionLabel={waiting ? 'Review applications' : 'Manage project'} />
    })}
    {!owned.length && <div className="surface"><h2>No projects yet</h2>
      <p>Publish a project, research idea or competition entry and recruit teammates.</p></div>}
  </section>
}

export function ProjectsPage({ connection, viewerId, page, item, section, guest }: {
  connection: ProjectsConnection & { demoState?: unknown }; viewerId: string
  page: 'create' | 'explore' | 'activity'; item?: string; section?: ProjectSection; guest?: boolean
}) {
  const projects = connection.snapshot?.projects ?? []
  const detail = item ? projects.find(view => view.id === item) : undefined
  return <>
    <ProjectsFeedback connection={connection} />
    {guest && <p className="notice">Project Partner Finder demo data stays on this device.</p>}
    {!connection.ready && !connection.readError && <LoadingScreen label="Project Partner Finder" />}
    {connection.ready && page === 'create' && <ProjectPostForm connection={connection}
      posted={id => { location.hash = exploreLink('projects',id) }} />}
    {connection.ready && page === 'explore' && !item && <ExploreProjects projects={projects} />}
    {connection.ready && page === 'explore' && item && (detail
      ? <ProjectDetail view={detail} connection={connection} viewerId={viewerId} />
      : <section className="surface"><h2>Project unavailable</h2>
        <p>This project may have been closed or completed.</p>
        <a className="secondary" href={exploreLink('projects')}>Back to projects</a></section>)}
    {connection.ready && page === 'activity' && <ActivityProjects projects={projects} section={section ?? 'projects'} viewerId={viewerId} />}
  </>
}
