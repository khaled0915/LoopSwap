import { useState } from 'react'
import { projectCategories, projectLimits, type ProjectCommand, type ProjectDraft } from '../lib/projectContract'
import { uuid } from '../lib/skillExchange'
import type { ProjectsConnection } from '../lib/useProjects'

function chips(value: string) {
  return value.split(',').map(item => item.trim().toLowerCase()).filter(Boolean).slice(0, 6)
}

export const emptyProjectDraft: ProjectDraft = {
  title: '', description: '', category: 'Academic Project', objectives: '',
  requiredSkills: [], desiredRoles: [], maxTeamSize: 3, duration: '', availability: '', collaboration: 'either',
}

// The create form keeps its own local state because project posts are single-shot writes —
// unlike swap drafts there is no cross-screen prefill flow to preserve.
export function ProjectPostForm({ connection, posted }: {
  connection: ProjectsConnection; posted: (id: string) => void
}) {
  const [draft, setDraft] = useState(emptyProjectDraft)
  const [skills, setSkills] = useState('')
  const [roles, setRoles] = useState('')
  const [submitting, setSubmitting] = useState(false)
  const set = (patch: Partial<ProjectDraft>) => setDraft(current => ({ ...current, ...patch }))
  const valid = draft.title.trim().length >= projectLimits.title[0]
    && draft.description.trim().length >= projectLimits.description[0]
    && draft.objectives.trim().length >= projectLimits.objectives[0]
    && chips(skills).length > 0 && chips(roles).length > 0
    && draft.duration.trim().length >= projectLimits.duration[0]
    && draft.availability.trim().length >= projectLimits.availabilityText[0]

  async function submit(event: React.FormEvent) {
    event.preventDefault()
    if (!valid || !connection.writable || submitting) return
    setSubmitting(true)
    const projectId = uuid()
    const command: ProjectCommand = { type: 'createPost', projectId, post: {
      ...draft, requiredSkills: chips(skills), desiredRoles: chips(roles),
    } }
    const sent = await connection.dispatch(command)
    setSubmitting(false)
    if (sent) posted(projectId)
  }

  return <form className="surface project-form" onSubmit={submit}>
    <h2>Recruit your team</h2>
    <p className="meta">Publish a project, research idea, competition or startup concept and find AIUB teammates.</p>
    <div className="form-section-head">
      <span className="form-section-num" aria-hidden="true">1</span>
      <h3>The idea</h3><span className="form-section-step">Step 1 of 3</span>
    </div>
    <label>Project title<input required minLength={projectLimits.title[0]} maxLength={projectLimits.title[1]}
      value={draft.title} onChange={e => set({ title: e.target.value })}
      placeholder="AIUB Hackathon: campus navigation assistant" /></label>
    <label>Category<select value={draft.category} onChange={e => set({ category: e.target.value as ProjectDraft['category'] })}>
      {projectCategories.map(category => <option key={category}>{category}</option>)}
    </select></label>
    <label>Description<textarea required minLength={projectLimits.description[0]} maxLength={projectLimits.description[1]} rows={4}
      value={draft.description} onChange={e => set({ description: e.target.value })}
      placeholder="What are you building, researching or competing in?" /></label>
    <label>Objectives<textarea required minLength={projectLimits.objectives[0]} maxLength={projectLimits.objectives[1]} rows={2}
      value={draft.objectives} onChange={e => set({ objectives: e.target.value })}
      placeholder="Ship a working prototype in four weeks…" /></label>
    <div className="form-section-head">
      <span className="form-section-num" aria-hidden="true">2</span>
      <h3>Who you need</h3><span className="form-section-step">Step 2 of 3</span>
    </div>
    <div className="form-grid">
      <label>Required skills<input value={skills} onChange={e => setSkills(e.target.value)} maxLength={200}
        placeholder="react, typescript, ui design" aria-describedby="skills-hint" />
        <span className="meta" id="skills-hint">Comma-separated, up to {projectLimits.skills}</span></label>
      <label>Desired team roles<input value={roles} onChange={e => setRoles(e.target.value)} maxLength={160}
        placeholder="frontend developer, designer" aria-describedby="roles-hint" />
        <span className="meta" id="roles-hint">Comma-separated, up to {projectLimits.roles}</span></label>
    </div>
    <div className="form-grid">
      <label>Team size (including you)<input type="number" required min={projectLimits.teamSize[0]} max={projectLimits.teamSize[1]}
        value={draft.maxTeamSize} onChange={e => set({ maxTeamSize: Number(e.target.value) })} /></label>
      <label>Expected duration<input required maxLength={projectLimits.duration[1]} value={draft.duration}
        onChange={e => set({ duration: e.target.value })} placeholder="4 weeks" /></label>
    </div>
    <div className="form-section-head">
      <span className="form-section-num" aria-hidden="true">3</span>
      <h3>Working style</h3><span className="form-section-step">Step 3 of 3</span>
    </div>
    <label>Availability expectation<input required maxLength={projectLimits.availabilityText[1]} value={draft.availability}
      onChange={e => set({ availability: e.target.value })} placeholder="Evenings after 6pm, twice a week" /></label>
    <fieldset>
      <legend>Collaboration preference</legend>
      <div className="chips" role="group" aria-label="Collaboration preference">
        {(['either','on campus','online'] as const).map(mode => <button key={mode} type="button"
          aria-pressed={draft.collaboration === mode} onClick={() => set({ collaboration: mode })}>{mode}</button>)}
      </div>
    </fieldset>
    <button className="action project-publish" disabled={!valid || !connection.writable || submitting}>
      {submitting ? 'Publishing…' : 'Publish project'}</button>
    <p className="meta project-publish-note">Visible to all AIUB students</p>
  </form>
}
