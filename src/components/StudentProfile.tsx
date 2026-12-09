import { useState, type ReactNode } from 'react'
import { CalendarClock, Pencil } from 'lucide-react'
import { formatDhaka } from '../lib/dhakaTime'
import { exploreLink } from '../lib/navigation'
import { emptyProfileDetails, initials, type ProfileUpdate, type StudentProfile as Student } from '../lib/profileDetails'
import { ProgramSelect } from './ProgramSelect'
import type { QuickHelpAvailability } from '../lib/quickHelpContract'
import type { activityCounts } from '../lib/studentActivity'
import { skillLabel } from '../lib/skillExchange'

const listFields = [
  ['teachSkills','Skills I can teach'], ['learnSkills','Skills I want to learn'],
  ['courses','My courses'], ['helpTopics','Subjects I can help with'],
] as const
const preferences = { either: 'Online or on campus', campus: 'On campus', online: 'Online' } as const

export function StudentProfile({ profile, guest, showcase, studentVerified, counts, helpReady, availability, save, writable, actions, projectsJoined = 0 }: {
  profile: Student; guest: boolean; showcase: boolean; studentVerified: boolean; counts: ReturnType<typeof activityCounts>;
  helpReady: boolean; availability: QuickHelpAvailability[]; save?: (change: ProfileUpdate) => Promise<boolean>; writable: boolean;
  actions: ReactNode; projectsJoined?: number
}) {
  const [editing,setEditing] = useState(false)
  const details = profile.details ?? emptyProfileDetails
  return <>
    <section className="surface profile-card">
      {editing && save ? <ProfileForm profile={profile} save={save} writable={writable} fixedName={showcase} close={() => setEditing(false)} /> : <>
        <div className="profile-hero">
          <span className="avatar large" aria-hidden="true">{initials(profile.name)}</span>
          <div className="profile-hero-text">
            <h2>{profile.name}</h2>
            <p className="profile-program">{details.program || 'Program not added'}{details.faculty ? ' · ' + details.faculty : ''}</p>
            <p className="meta">{guest ? 'Demo persona' : showcase ? 'Showcase sandbox' : 'Campus Skill Exchange'}</p>
          </div>
          {save && <button className="profile-edit" onClick={() => setEditing(true)}><Pencil size={14} aria-hidden="true" />Edit profile</button>}
        </div>
        {!guest && <p className="meta">{showcase ? 'Showcase demo account'
          : studentVerified ? 'AIUB student email verified' : 'AIUB student email unverified'}</p>}
        <div className="profile-stats" aria-label="Learning record summary">
          <span><strong>{counts.swaps}</strong>swaps completed</span>
          <span><strong>{helpReady ? counts.provided : '—'}</strong>students helped</span>
          <span><strong>{projectsJoined}</strong>projects joined</span>
        </div>
        <div className="profile-skills">
          <h3>Skills you teach</h3>
          <div className="profile-chip-row teach">
            {details.teachSkills.map(skill => <span key={skill}>{skill}</span>)}
            {save && <button className="profile-chip-add" onClick={() => setEditing(true)}>Add</button>}
          </div>
          {!details.teachSkills.length && <p className="meta">Not added yet</p>}
          <p className="profile-skill-note">These power your swap matches and helper ranking</p>
          <h3>Skills you want to learn</h3>
          <div className="profile-chip-row learn">
            {details.learnSkills.map(skill => <span key={skill}>{skill}</span>)}
            {save && <button className="profile-chip-add" onClick={() => setEditing(true)}>Add</button>}
          </div>
          {!details.learnSkills.length && <p className="meta">Not added yet</p>}
        </div>
        <div className="profile-availability">
          <CalendarClock size={17} aria-hidden="true" />
          <span>{details.availability || 'Availability not added'}</span>
          {save && <button className="profile-inline-edit" aria-label="Edit availability" onClick={() => setEditing(true)}><Pencil size={14} aria-hidden="true" /></button>}
        </div>
        <p className="profile-skill-note">Helpers and teammates see this before inviting you</p>
        <details className="profile-more">
          <summary>More profile details</summary>
          <dl className="profile-details">
            {details.studentId && <><dt>Student ID</dt><dd>{details.studentId}</dd></>}
            <dt>Academic program</dt><dd>{details.program || 'Not added'}</dd>
            <dt>Faculty</dt><dd>{details.faculty || 'Not added'}</dd>
            <dt>Meeting preference</dt><dd>{preferences[details.meetingPreference]}</dd>
            <dt>My courses</dt><dd>{details.courses.join(', ') || 'Not added'}</dd>
            <dt>Subjects I can help with</dt><dd>{details.helpTopics.join(', ') || 'Not added'}</dd>
          </dl>
        </details>
      </>}
    </section>
    <section className="surface"><h2>Helper availability</h2>
      {availability.length ? <ul className="help-list">{availability.map(slot => <li key={slot.topic + ':' + slot.meetingMode}>
        <strong>{skillLabel(slot.topic)}{slot.courseCode && ' · ' + slot.courseCode}</strong>
        <p className="meta">{preferences[slot.meetingMode]} · {formatDhaka(slot.availableFrom)} – {formatDhaka(slot.availableUntil)} Dhaka time</p>
      </li>)}</ul> : <p>{helpReady ? 'No active helper availability.' : 'Helper availability is loading or unavailable.'}</p>}
      <a className="secondary panel-link" href={exploreLink('quick-help')}>Manage helper availability</a>
    </section>
    <section className="surface"><h2>Learning record</h2><dl className="profile-details">
      <dt>Completed exchanges</dt><dd>{counts.swaps}</dd>
      <dt>Help provided</dt><dd>{helpReady ? counts.provided : '—'}</dd>
      <dt>Help received</dt><dd>{helpReady ? counts.received : '—'}</dd>
      <dt>Leaderboard</dt><dd>{details.showOnLeaderboard === false ? 'Hidden' : 'Visible'}</dd>
    </dl>
    <a className="secondary panel-link" href="#leaderboard">View leaderboard</a></section>
    <section className="surface"><h2>Settings</h2>
      <a className="secondary panel-link" href="#engine">{guest || showcase ? 'Demo Tools' : 'Matching inspector'}</a>
      {actions}
    </section>
  </>
}

function ProfileForm({ profile, save, writable, fixedName, close }: {
  profile: Student; save: (change: ProfileUpdate) => Promise<boolean>; writable: boolean; fixedName: boolean; close: () => void
}) {
  const details = profile.details ?? emptyProfileDetails
  const [program, setProgram] = useState(details.program)
  const [programError, setProgramError] = useState('')
  return <form className="profile-form" onSubmit={async e => {
    e.preventDefault()
    if (!program) {
      setProgramError('Choose your faculty and academic program.')
      return
    }
    const data = new FormData(e.currentTarget)
    const field = (key: string) => String(data.get(key) ?? '').trim()
    const tags = (key: string) => field(key).split(',').map(value => value.trim()).filter(Boolean)
    const meeting = field('meetingPreference')
    if (await save({ type: 'updateProfile', name: field('name'), details: {
      studentId: field('studentId'), department: '', faculty: '', program, availability: field('availability'),
      teachSkills: tags('teachSkills'), learnSkills: tags('learnSkills'), courses: tags('courses'), helpTopics: tags('helpTopics'),
      meetingPreference: meeting === 'campus' || meeting === 'online' ? meeting : 'either',
      showOnLeaderboard: data.get('showOnLeaderboard') === 'on',
    } })) close()
  }}>
    <label>Display name<input name="name" required minLength={2} maxLength={40} readOnly={fixedName} defaultValue={profile.name} /></label>
    <label>Student ID (optional)<input name="studentId" maxLength={32} defaultValue={details.studentId} /></label>
    <ProgramSelect value={program} required disabled={!writable}
      onChange={entry => { setProgram(entry?.name ?? ''); setProgramError('') }} />
    {programError && <p role="alert">{programError}</p>}
    <p className="meta">Separate skills, courses, and subjects with commas. Use up to 12 entries in each list.</p>
    {listFields.map(([key,label]) => <label key={key}>{label}<input name={key} maxLength={600} defaultValue={details[key].join(', ')} /></label>)}
    <label>Availability preference<input name="availability" maxLength={120} defaultValue={details.availability} /></label>
    <label className="checkline"><input name="showOnLeaderboard" type="checkbox" defaultChecked={details.showOnLeaderboard !== false} />
      Show my name on the leaderboard</label>
    <label>Meeting preference<select name="meetingPreference" defaultValue={details.meetingPreference}>
      {Object.entries(preferences).map(([key,label]) => <option key={key} value={key}>{label}</option>)}
    </select></label>
    <button className="action" disabled={!writable}>Save profile</button>
    <button type="button" className="secondary" onClick={close}>Cancel editing</button>
  </form>
}
