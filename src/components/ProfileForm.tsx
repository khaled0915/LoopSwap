import { useState } from 'react'
import { findProgram } from '../lib/aiubPrograms'
import { emptyProfileDetails, meetingPreferences, type ProfileUpdate, type StudentProfile } from '../lib/profileDetails'
import { aiubName, declaredUniversity } from '../lib/universities'
import { ProgramSelect } from './ProgramSelect'

const listFields = [
  ['teachSkills','Skills I can teach'], ['learnSkills','Skills I want to learn'],
  ['courses','My courses'], ['helpTopics','Subjects I can help with'],
] as const

export function ProfileForm({ profile, save, writable, fixedName, close }: {
  profile: StudentProfile; save: (change: ProfileUpdate) => Promise<boolean>; writable: boolean; fixedName: boolean; close: () => void
}) {
  const details = profile.details ?? emptyProfileDetails
  const declared = declaredUniversity(details.university,details.program)
  const [place, setPlace] = useState(!declared ? '' : declared === aiubName ? 'aiub' : 'other')
  const [aiubProgram, setAiubProgram] = useState(findProgram(details.program)?.name ?? '')
  const [placeError, setPlaceError] = useState('')
  return <form className="profile-form" onSubmit={async e => {
    e.preventDefault()
    if (!place || (place === 'aiub' && !aiubProgram)) {
      setPlaceError(place ? 'Choose your faculty and academic program.' : 'Choose where you study.')
      return
    }
    const data = new FormData(e.currentTarget)
    const field = (key: string) => String(data.get(key) ?? '').trim()
    const tags = (key: string) => field(key).split(',').map(value => value.trim()).filter(Boolean)
    const meeting = field('meetingPreference')
    if (await save({ type: 'updateProfile', name: field('name'), details: {
      studentId: field('studentId'), department: '', faculty: '', availability: field('availability'),
      university: place === 'aiub' ? aiubName : field('university'),
      program: place === 'aiub' ? aiubProgram : field('program'),
      teachSkills: tags('teachSkills'), learnSkills: tags('learnSkills'), courses: tags('courses'), helpTopics: tags('helpTopics'),
      meetingPreference: meeting === 'campus' || meeting === 'online' ? meeting : 'either',
      showOnLeaderboard: data.get('showOnLeaderboard') === 'on',
    } })) close()
  }}>
    <label>Display name<input name="name" required minLength={2} maxLength={40} readOnly={fixedName} defaultValue={profile.name} /></label>
    <label>Student ID (optional)<input name="studentId" maxLength={32} defaultValue={details.studentId} /></label>
    <label>University (required)<select value={place} disabled={!writable}
      onChange={e => { setPlace(e.target.value); setPlaceError('') }}>
      <option value="">Choose where you study</option>
      <option value="aiub">AIUB</option>
      <option value="other">Another university</option>
    </select></label>
    {place === 'aiub' && <ProgramSelect value={aiubProgram} required disabled={!writable}
      onChange={entry => { setAiubProgram(entry?.name ?? ''); setPlaceError('') }} />}
    {place === 'other' && <>
      <label>University name<input name="university" required minLength={2} maxLength={100} autoComplete="organization"
        defaultValue={declared === aiubName ? '' : details.university} /></label>
      <label>Department or program<input name="program" required minLength={2} maxLength={96}
        defaultValue={findProgram(details.program) && declared === aiubName ? '' : details.program} /></label>
    </>}
    {placeError && <p role="alert">{placeError}</p>}
    <p className="meta">Other students see your university and program, marked as self-declared. LoopSwap does not check them.</p>
    <p className="meta">Separate skills, courses, and subjects with commas. Use up to 12 entries in each list.</p>
    {listFields.map(([key,label]) => <label key={key}>{label}<input name={key} maxLength={600} defaultValue={details[key].join(', ')} /></label>)}
    <label>Availability preference<input name="availability" maxLength={120} defaultValue={details.availability} /></label>
    <label className="checkline"><input name="showOnLeaderboard" type="checkbox" defaultChecked={details.showOnLeaderboard !== false} />
      Show my name on the leaderboard</label>
    <label>Meeting preference<select name="meetingPreference" defaultValue={details.meetingPreference}>
      {Object.entries(meetingPreferences).map(([key,label]) => <option key={key} value={key}>{label}</option>)}
    </select></label>
    <button className="action" disabled={!writable}>Save profile</button>
    <button type="button" className="secondary" onClick={close}>Cancel editing</button>
  </form>
}
