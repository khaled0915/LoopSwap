import { useState } from 'react'
import { projectLimits, type ApplicationDraft } from '../lib/projectContract'
import type { ProjectsConnection } from '../lib/useProjects'

function chips(value: string) {
  return value.split(',').map(item => item.trim().toLowerCase()).filter(Boolean).slice(0, 6)
}

export function ProjectApplicationForm({ connection, projectId, done }: {
  connection: ProjectsConnection; projectId: string; done: () => void
}) {
  const [skills,setSkills] = useState('')
  const [contribution,setContribution] = useState('')
  const [experience,setExperience] = useState('')
  const [availability,setAvailability] = useState('')
  const [motivation,setMotivation] = useState('')
  const [submitting,setSubmitting] = useState(false)
  const valid = chips(skills).length > 0
    && contribution.trim().length >= projectLimits.contribution[0]
    && experience.trim().length >= projectLimits.experience[0]
    && availability.trim().length >= projectLimits.availabilityText[0]
    && motivation.trim().length >= projectLimits.motivation[0]

  async function submit(event: React.FormEvent) {
    event.preventDefault()
    if (!valid || !connection.writable || submitting) return
    setSubmitting(true)
    const application: ApplicationDraft = { skills: chips(skills), contribution: contribution.trim(),
      experience: experience.trim(), availability: availability.trim(), motivation: motivation.trim() }
    const sent = await connection.dispatch({ type: 'apply', projectId, application })
    setSubmitting(false)
    if (sent) done()
  }

  return <form className="surface" onSubmit={submit}>
    <h2>Apply to join this team</h2>
    <label>Your relevant skills<input required value={skills} maxLength={200} onChange={e => setSkills(e.target.value)}
      placeholder="react, typescript, figma" aria-describedby="apply-skills-hint" />
      <span className="meta" id="apply-skills-hint">Comma-separated, up to {projectLimits.skills}</span></label>
    <label>Intended contribution<textarea required rows={2} minLength={projectLimits.contribution[0]} maxLength={projectLimits.contribution[1]}
      value={contribution} onChange={e => setContribution(e.target.value)}
      placeholder="I can build the frontend screens and wire the map view…" /></label>
    <label>Experience<textarea required rows={2} minLength={projectLimits.experience[0]} maxLength={projectLimits.experience[1]}
      value={experience} onChange={e => setExperience(e.target.value)}
      placeholder="Built two course projects in React, one hackathon last year…" /></label>
    <label>Availability<input required maxLength={projectLimits.availabilityText[1]} value={availability}
      onChange={e => setAvailability(e.target.value)} placeholder="Weekday evenings, weekends" /></label>
    <label>Motivation<textarea required rows={2} minLength={projectLimits.motivation[0]} maxLength={projectLimits.motivation[1]}
      value={motivation} onChange={e => setMotivation(e.target.value)}
      placeholder="Why do you want to join this project?" /></label>
    <button className="action" disabled={!valid || !connection.writable || submitting}>
      {submitting ? 'Sending…' : 'Send application'}</button>
  </form>
}
