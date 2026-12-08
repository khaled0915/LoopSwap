import { useState } from 'react'
import { Users } from 'lucide-react'
import { projectCategories, type ProjectView } from '../lib/projectContract'
import { exploreLink } from '../lib/navigation'
import { AuthorLine } from './AuthorLine'

function seats(view: ProjectView) {
  return view.openSeats <= 0 ? 'Team full' : `${view.openSeats} of ${view.maxTeamSize} seats open`
}

export function ProjectCard({ view, activity }: { view: ProjectView; activity?: string }) {
  return <article className="surface community-card">
    <div className="card-head"><h2>{view.title}</h2><span className={'tag community-tag status-' + view.status}>
      {view.status.replace('_',' ')}</span></div>
    <AuthorLine name={view.ownerName} program={view.ownerProgram} faculty={view.ownerFaculty} />
    <p className="meta">{view.category} · {view.duration} · {view.collaboration}</p>
    <p>{view.description.length > 160 ? view.description.slice(0,159).trimEnd() + '…' : view.description}</p>
    <p className="meta">Needs: {view.requiredSkills.join(', ')}</p>
    <p className="meta"><Users size={13} aria-hidden="true" /> {seats(view)}
      {view.fit?.matchedSkills.length ? ' · You match: ' + view.fit.matchedSkills.join(', ') : ''}</p>
    {activity && <p className="meta">{activity}</p>}
    <a className="secondary panel-link" href={exploreLink('projects',view.id)}>Open project</a>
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
    {ranked.map(view => <ProjectCard key={view.id} view={view} />)}
    {!ranked.length && <section className="surface"><h2>No matching projects</h2>
      <p>Try a different search or filter — or publish your own project and recruit a team.</p></section>}
  </>
}
