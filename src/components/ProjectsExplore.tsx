import { useState } from 'react'
import { projectCategories, type ProjectView } from '../lib/projectContract'
import { displayIdentity, shortIdentityLine } from '../lib/authorIdentity'
import { exploreLink } from '../lib/navigation'
import { initials } from '../lib/profileDetails'

function seatInfo(view: ProjectView) {
  const filled = Math.max(0, Math.min(view.maxTeamSize, view.maxTeamSize - view.openSeats))
  const full = view.openSeats <= 0 || view.status === 'team_full'
  return { filled, full, pct: view.maxTeamSize > 0 ? Math.round((filled / view.maxTeamSize) * 100) : 0 }
}

export function ProjectCard({ view, activity, actionLabel }: { view: ProjectView; activity?: string; actionLabel?: string }) {
  const seats = seatInfo(view)
  const matched = view.fit?.matchedSkills ?? []
  return <article className={'surface project-card' + (seats.full ? ' project-full' : '')}>
    <div className="project-top">
      <span className="project-cat">{view.category}</span>
      <span className="project-badges">
        {seats.full && <span className="project-teamfull">Team full</span>}
        {!seats.full && matched.length > 0 && <span className="project-match">Matches your skills</span>}
        {view.status !== 'open' && view.status !== 'team_full' &&
          <span className={'tag status-' + view.status}>{view.status.replace('_',' ')}</span>}
      </span>
    </div>
    <h2 className="project-title">{view.title}</h2>
    <p className="project-desc">{view.description}</p>
    <p className="project-owner">
      <span className="mini-avatar" aria-hidden="true">{initials(view.ownerName)}</span>
      <span>{view.ownerName} · {shortIdentityLine(displayIdentity(view.ownerName,view.ownerProgram,view.ownerFaculty,view.ownerUniversity))}</span>
    </p>
    <div className="project-skills" aria-label="Required skills">
      {view.requiredSkills.map(skill => <span key={skill}
        className={matched.includes(skill) ? 'matched' : undefined}>{skill}</span>)}
    </div>
    {seats.full
      ? <p className="project-seats-text project-full-note">This team is full</p>
      : <div className="project-seats" aria-label={`${seats.filled} of ${view.maxTeamSize} seats filled`}>
        <div className="project-seats-bar"><i style={{ width: seats.pct + '%' }} /></div>
        <p className="project-seats-text">{seats.filled} of {view.maxTeamSize} seats filled — {view.openSeats} open</p>
      </div>}
    <p className="meta project-meta-line">{view.duration} · {view.collaboration}</p>
    {activity && <p className="meta project-activity">{activity}</p>}
    {seats.full
      ? <a className="project-view" href={exploreLink('projects',view.id)}>View project</a>
      : <a className="project-open" href={exploreLink('projects',view.id)}>{actionLabel ?? 'Open project'}</a>}
  </article>
}

export function ExploreProjects({ projects }: { projects: ProjectView[] }) {
  const [search,setSearch] = useState('')
  const [category,setCategory] = useState('All categories')
  const [filter,setFilter] = useState<'all' | 'fit' | 'seats'>('all')
  const needle = search.trim().toLowerCase()
  const visible = projects.filter(view => {
    if (view.status === 'closed' || view.status === 'completed') return false
    if (filter === 'fit' && !view.fit?.matchedSkills.length) return false
    if (filter === 'seats' && view.openSeats <= 0) return false
    if (category !== 'All categories' && view.category !== category) return false
    if (!needle) return true
    return [view.title, view.description, view.category, view.ownerName,
      ...view.requiredSkills, ...view.desiredRoles].some(value => value.toLowerCase().includes(needle))
  })
  // AI-guided ordering: projects matching the viewer's real profile skills surface first.
  const ranked = [...visible].sort((a,b) =>
    (b.fit?.matchedSkills.length ?? 0) - (a.fit?.matchedSkills.length ?? 0) || Date.parse(b.createdAt) - Date.parse(a.createdAt))
  return <>
    <div className="form-grid">
      <label>Search projects<input value={search} maxLength={80} placeholder="Search by skill, role or title"
        onChange={e => setSearch(e.target.value)} /></label>
      <label>Category<select value={category} onChange={e => setCategory(e.target.value)}>
        <option>All categories</option>{projectCategories.map(value => <option key={value}>{value}</option>)}
      </select></label>
    </div>
    <div className="chips" role="group" aria-label="Project filters">
      <button aria-pressed={filter === 'all'} onClick={() => setFilter('all')}>All open</button>
      <button aria-pressed={filter === 'fit'} onClick={() => setFilter('fit')}>Matches my skills</button>
      <button aria-pressed={filter === 'seats'} onClick={() => setFilter('seats')}>Has open seats</button>
    </div>
    <div className="card-grid">{ranked.map(view => <ProjectCard key={view.id} view={view} />)}</div>
    {!ranked.length && <section className="surface"><h2>No matching projects</h2>
      <p>Try a different search or filter — or publish your own project and recruit a team.</p></section>}
  </>
}
