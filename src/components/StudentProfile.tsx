import { useState, type ReactNode } from 'react'
import { CalendarClock, Pencil } from 'lucide-react'
import { formatDhaka } from '../lib/dhakaTime'
import { exploreLink } from '../lib/navigation'
import { emptyProfileDetails, initials, meetingPreferences, type ProfileUpdate, type StudentProfile as Student } from '../lib/profileDetails'
import { declaredUniversity, selfDeclaredUniversity } from '../lib/universities'
import { ProfileForm } from './ProfileForm'
import type { QuickHelpAvailability } from '../lib/quickHelpContract'
import type { activityCounts } from '../lib/studentActivity'
import { skillLabel } from '../lib/skillExchange'

export function StudentProfile({ profile, guest, showcase, aiubEmailConfirmed, counts, helpReady, availability, save, writable, actions, projectsJoined = 0 }: {
  profile: Student; guest: boolean; showcase: boolean; aiubEmailConfirmed: boolean; counts: ReturnType<typeof activityCounts>;
  helpReady: boolean; availability: QuickHelpAvailability[]; save?: (change: ProfileUpdate) => Promise<boolean>; writable: boolean;
  actions: ReactNode; projectsJoined?: number
}) {
  const [editing,setEditing] = useState(false)
  const details = profile.details ?? emptyProfileDetails
  const university = declaredUniversity(details.university,details.program)
  return <>
    <section className="surface profile-card">
      {editing && save ? <ProfileForm profile={profile} save={save} writable={writable} fixedName={showcase} close={() => setEditing(false)} /> : <>
        <div className="profile-hero">
          <span className="avatar large" aria-hidden="true">{initials(profile.name)}</span>
          <div className="profile-hero-text">
            <h2>{profile.name}</h2>
            <p className="profile-program">{details.program || 'Program not added'}{details.faculty ? ' · ' + details.faculty : ''}</p>
            {!guest && <p className="meta">{university ? selfDeclaredUniversity(university) : 'University not added'}</p>}
            <p className="meta">{guest ? 'Demo persona' : showcase ? 'Showcase sandbox' : 'Campus Skill Exchange'}</p>
          </div>
          {save && <button className="profile-edit" onClick={() => setEditing(true)}><Pencil size={14} aria-hidden="true" />Edit profile</button>}
        </div>
        {showcase && !guest && <p className="meta">Showcase demo account</p>}
        {aiubEmailConfirmed && !showcase && <p className="meta">AIUB email confirmed</p>}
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
          <p className="profile-skill-note">Used for swap suggestions, and shown with your help offers and project applications</p>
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
        <p className="profile-skill-note">Only you can see this</p>
        <details className="profile-more">
          <summary>More profile details</summary>
          <dl className="profile-details">
            {details.studentId && <><dt>Student ID</dt><dd>{details.studentId}</dd></>}
            <dt>University</dt><dd>{university ? selfDeclaredUniversity(university) : 'Not added'}</dd>
            <dt>Program</dt><dd>{details.program || 'Not added'}</dd>
            {details.faculty && <><dt>Faculty</dt><dd>{details.faculty}</dd></>}
            <dt>Meeting preference</dt><dd>{meetingPreferences[details.meetingPreference]}</dd>
            <dt>My courses</dt><dd>{details.courses.join(', ') || 'Not added'}</dd>
            <dt>Subjects I can help with</dt><dd>{details.helpTopics.join(', ') || 'Not added'}</dd>
          </dl>
        </details>
      </>}
    </section>
    <section className="surface"><h2>Helper availability</h2>
      {availability.length ? <ul className="help-list">{availability.map(slot => <li key={slot.topic + ':' + slot.meetingMode}>
        <strong>{skillLabel(slot.topic)}{slot.courseCode && ' · ' + slot.courseCode}</strong>
        <p className="meta">{meetingPreferences[slot.meetingMode]} · {formatDhaka(slot.availableFrom)} – {formatDhaka(slot.availableUntil)} Dhaka time</p>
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
