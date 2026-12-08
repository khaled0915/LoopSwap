import { previewRing } from '../lib/cycleEngine'
import { exampleCourses, kinds, makePost, spots, suggestedSkills, swapKindLabel, type Draft, type Profile } from '../lib/skillExchange'
import type { Demo } from '../lib/useDemoExchange'

interface Props { demo: Demo; profile: Profile; draft: Draft; update: (draft: Draft) => void; id: string;
  submit: (post: ReturnType<typeof makePost>) => Promise<void>; discard?: () => void }

export function Post({ demo, profile, draft, update, id, submit, discard }: Props) {
  const post = makePost(profile, draft, id)
  const valid = !!post.needSkill && !!post.offerSkill && post.needSkill !== post.offerSkill && !!post.slot.trim()
  const preview = valid && !draft.targetIntentId && previewRing(demo.exchange.intents, post,demo.exchange.busyUserIds)
  function set<K extends keyof Draft>(field: K, value: Draft[K]) { update({ ...draft, [field]: value }) }
  return <>
    <h2 className="form-heading">Post a swap</h2>
    <form onSubmit={async e => {
      e.preventDefault()
      if (valid && demo.writable) await submit(post)
    }}>
      {draft.lockedSkills ? <>
        <fieldset><legend>I Can Help With</legend><p className="locked-skill">{draft.offerSkill}</p></fieldset>
        <fieldset><legend>I Need Help With</legend><p className="locked-skill">{draft.needSkill}</p></fieldset>
        <p className="notice" role="note">Direct request to {draft.replyTo ?? 'a student'} — the skills mirror their post exactly,
          so you teach what they need and learn what they offer. Discard the draft to write your own swap instead.</p>
      </> : (['offerSkill','needSkill'] as const).map(field => <fieldset key={field}>
        <legend>{field === 'offerSkill' ? 'I Can Help With' : 'I Need Help With'}</legend>
        <p className="meta">Example courses / suggested skills</p>
        <SkillChoices label="Example courses" options={exampleCourses} selected={draft[field]} choose={value => set(field, value)} />
        <SkillChoices label="Suggested skills" options={suggestedSkills} selected={draft[field]} choose={value => set(field, value)} />
        <input aria-label={field === 'offerSkill' ? 'Offered skill' : 'Requested skill'} value={draft[field]} required maxLength={field === 'offerSkill' ? 120 : 48}
          placeholder={field === 'offerSkill' ? 'Skills you can teach, separated by commas' : 'One course or skill you want to learn'}
          onChange={e => set(field, field === 'needSkill' ? e.target.value.replace(/,/g, '') : e.target.value)} />
      </fieldset>)}
      <div className="form-grid">
        <label>Duration<select value={draft.durationMins} onChange={e => set('durationMins', Number(e.target.value) as Draft['durationMins'])}>
          {[20,30,45].map(n => <option key={n} value={n}>{n} minutes</option>)}</select></label>
        <label>Campus spot<select value={draft.campusSpot} onChange={e => set('campusSpot', e.target.value)}>
          {spots.map(s => <option key={s}>{s}</option>)}</select></label>
        <label>Course (optional)<input maxLength={24} value={draft.courseCode ?? ''} placeholder="CSC 2108" onChange={e => set('courseCode', e.target.value)} /></label>
        <label>Swap type<select value={draft.kind} onChange={e => set('kind', e.target.value as Draft['kind'])}>
          {kinds.map(kind => <option key={kind} value={kind}>{swapKindLabel(kind)}</option>)}
        </select></label>
      </div>
      <label>Available time<input value={draft.slot} required maxLength={64} onChange={e => set('slot', e.target.value)} /></label>
      <p className={preview || draft.targetIntentId ? 'notice match' : 'notice'} role="status">{draft.targetIntentId
        ? `This sends a direct swap request to ${draft.replyTo ?? 'the student'}. Your 1-1 Swap Ring locks as soon as they accept.`
        : preview
          ? demo.guest ? `This post will immediately close a ${preview.intentIds.length}-way Swap Ring!`
            : `This post could close a ${preview.intentIds.length}-way Swap Ring.`
          : valid ? 'Your post will be available for a future ring.' : 'Choose two different skills and an available time.'}</p>
      <button className="action" disabled={!valid || !demo.writable}>{draft.targetIntentId ? 'Send swap request' : 'Post swap request'}</button>
      {discard && <button className="secondary" type="button" disabled={demo.busy} onClick={discard}>Discard swap draft</button>}
    </form>
  </>
}

function SkillChoices({ label, options, selected, choose }: {
  label: string; options: readonly string[]; selected: string; choose: (value: string) => void
}) {
  return <>
    <p className="meta">{label}</p>
    <div className="chips" role="group" aria-label={label}>{options.map(option => <button key={option} type="button"
      aria-pressed={selected.toLowerCase() === option.toLowerCase()} onClick={() => choose(option)}>{option}</button>)}</div>
  </>
}
