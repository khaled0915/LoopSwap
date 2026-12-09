import { useState, type FormEvent } from 'react'
import type { QuickHelpAvailability, QuickHelpDraft } from '../lib/quickHelpContract'
import type { QuickHelpConnection } from '../lib/useQuickHelp'
import { fromDhakaInput, toDhakaInput } from '../lib/dhakaTime'

type AvailabilityInput = { topic: string; courseCode: string; meetingMode: QuickHelpAvailability['meetingMode']; from: string; until: string }
export type HelpFormDraft = AvailabilityInput & Pick<QuickHelpDraft,'title' | 'description' | 'urgency' | 'durationMins'> & {
  compensation: QuickHelpDraft['compensation']; maxBudget: string
}
export const defaultHelpDraft: HelpFormDraft = { title: '', description: '', urgency: 'normal', durationMins: 15,
  topic: '', courseCode: '', meetingMode: 'online', from: '', until: '', compensation: 'free', maxBudget: '' }

const field = (data: FormData, name: string) => String(data.get(name) ?? '')

function fee(data: FormData, name: string): number | null {
  const raw = field(data,name).trim()
  if (!raw) return null
  const value = Number(raw)
  return Number.isInteger(value) && value >= 1 ? value : null
}

function availability(data: FormData): QuickHelpAvailability {
  const mode = data.get('helpMode')
  return {
    topic: field(data,'topic'), courseCode: field(data,'courseCode') || null,
    meetingMode: data.get('meetingMode') === 'campus' ? 'campus' : 'online',
    availableFrom: fromDhakaInput(field(data,'from')), availableUntil: fromDhakaInput(field(data,'until')),
    helpMode: mode === 'paid' || mode === 'both' ? mode : 'volunteer',
    defaultRateBdt: fee(data,'defaultRate'),
    description: field(data,'expertise') || undefined,
  }
}

function AvailabilityFields({ helper = false, value, change, helperValue, helperChange }: {
  helper?: boolean; value?: AvailabilityInput; change?: (patch: Partial<AvailabilityInput>) => void
  helperValue?: HelperModeInput; helperChange?: (patch: Partial<HelperModeInput>) => void
}) {
  return <>
    <div className="form-grid">
      <label>{helper ? 'Topic you can help with' : 'Topic or skill'}
        <input name="topic" required maxLength={48} placeholder="JavaScript" value={value?.topic} onChange={e => change?.({ topic: e.target.value })} /></label>
      <label>Course (optional)<input name="courseCode" maxLength={24} placeholder="CSE101" value={value?.courseCode}
        onChange={e => change?.({ courseCode: e.target.value })} /></label>
    </div>
    <label>Meeting mode<select name="meetingMode" value={value?.meetingMode}
      onChange={e => change?.({ meetingMode: e.target.value === 'campus' ? 'campus' : 'online' })}>
      <option value="online">Online</option><option value="campus">On campus</option>
    </select></label>
    <label>Available from (Dhaka time)<input name="from" type="datetime-local" required value={value?.from}
      onChange={e => change?.({ from: e.target.value })} /></label>
    <label>Available until (Dhaka time)<input name="until" type="datetime-local" required value={value?.until}
      onChange={e => change?.({ until: e.target.value })} /></label>
    {helper && <HelperModeFields value={helperValue} change={helperChange} />}
  </>
}

type HelperModeInput = { helpMode: string; defaultRate: string }

function HelperModeFields({ value, change }: { value?: HelperModeInput; change?: (patch: Partial<HelperModeInput>) => void }) {
  return <>
    <label>Do you help for free or for a fee?<select name="helpMode" value={value?.helpMode ?? 'volunteer'}
      onChange={e => change?.({ helpMode: e.target.value })}>
      <option value="volunteer">Volunteer help — free</option>
      <option value="paid">Paid help — I charge a fee</option>
      <option value="both">Both — depends on the request</option>
    </select></label>
    {(value?.helpMode ?? 'volunteer') !== 'volunteer' && <label>Default session fee in BDT (optional)
      <input name="defaultRate" inputMode="numeric" pattern="[0-9]*" maxLength={6} placeholder="150"
        value={value?.defaultRate ?? ''} onChange={e => change?.({ defaultRate: e.target.value })} />
    </label>}
  </>
}

export function QuickHelpPost({ connection, draft, update, submit, discard }: {
  connection: QuickHelpConnection; draft: HelpFormDraft; update: (draft: HelpFormDraft) => void;
  submit: (request: QuickHelpDraft) => Promise<void>; discard?: () => void
}) {
  async function requestHelp(e: FormEvent<HTMLFormElement>) {
    e.preventDefault()
    const form = e.currentTarget
    const data = new FormData(form)
    const compensation = data.get('compensation')
    const request: QuickHelpDraft = {
      ...availability(data), title: field(data,'title'), description: field(data,'description'),
      urgency: data.get('urgency') === 'urgent' ? 'urgent' : 'normal',
      durationMins: Number(data.get('duration')) as QuickHelpDraft['durationMins'],
      compensation: compensation === 'paid' || compensation === 'either' ? compensation : 'free',
      maxBudgetBdt: fee(data,'maxBudget'),
    }
    if (connection.writable) await submit(request)
  }
  return <>
    <h2 className="form-heading">Request Quick Help</h2>
    <p className="intro">Ask for help with one problem. Share the details with the helper you accept.</p>
    <form onSubmit={requestHelp}>
      <label>Request title<input name="title" required maxLength={80} placeholder="i need help in my dlc lab project"
        value={draft.title} onChange={e => update({ ...draft, title: e.target.value })} /></label>
      <label>What did you try?<textarea name="description" required rows={3} maxLength={1500}
        value={draft.description} onChange={e => update({ ...draft, description: e.target.value })} /></label>
      <div className="form-grid">
        <label>Duration<select name="duration" value={draft.durationMins}
          onChange={e => update({ ...draft, durationMins: Number(e.target.value) as HelpFormDraft['durationMins'] })}>
          {[10,15,20].map(value => <option key={value} value={value}>{value} minutes</option>)}
        </select></label>
        <label>Urgency<select name="urgency" value={draft.urgency}
          onChange={e => update({ ...draft, urgency: e.target.value === 'urgent' ? 'urgent' : 'normal' })}>
          <option value="normal">Normal</option><option value="urgent">Urgent</option></select></label>
      </div>
      <AvailabilityFields value={draft} change={patch => update({ ...draft,...patch })} />
      <label>Help preference<select name="compensation" value={draft.compensation}
        onChange={e => update({ ...draft, compensation: e.target.value as HelpFormDraft['compensation'] })}>
        <option value="free">Free Help — volunteers only</option>
        <option value="paid">Paid Help — I can pay for tutoring</option>
        <option value="either">Free or Paid — either arrangement works</option>
      </select></label>
      {draft.compensation !== 'free' && <label>Maximum budget in BDT (optional)
        <input name="maxBudget" inputMode="numeric" pattern="[0-9]*" maxLength={6} placeholder="200"
          value={draft.maxBudget} onChange={e => update({ ...draft, maxBudget: e.target.value })} /></label>}
      {draft.compensation !== 'free' && <p className="meta">LoopSwap does not process payments. Students arrange payments directly between themselves.</p>}
      <button className="action" disabled={!connection.writable}>Post help request</button>
      {discard && <button className="secondary" type="button" disabled={connection.busy} onClick={discard}>Discard Quick Help draft</button>}
    </form>
  </>
}

type AvailabilityFormState = AvailabilityInput & HelperModeInput & { expertise: string }
const blankAvailability: AvailabilityFormState = { topic: '', courseCode: '', meetingMode: 'online', from: '', until: '',
  helpMode: 'volunteer', defaultRate: '', expertise: '' }

function stateFromListing(item: QuickHelpAvailability): AvailabilityFormState {
  return { topic: item.topic, courseCode: item.courseCode ?? '', meetingMode: item.meetingMode,
    from: toDhakaInput(Date.parse(item.availableFrom)), until: toDhakaInput(Date.parse(item.availableUntil)),
    helpMode: item.helpMode, defaultRate: item.defaultRateBdt ? String(item.defaultRateBdt) : '', expertise: item.description ?? '' }
}

export function QuickHelpAvailabilityForm({ connection, editing, done }: {
  connection: QuickHelpConnection; editing?: QuickHelpAvailability | null; done?: (saved: boolean) => void
}) {
  const [saved,setSaved] = useState(false)
  const [fields,setFields] = useState<AvailabilityFormState>(() => editing ? stateFromListing(editing) : blankAvailability)
  const update = (patch: Partial<AvailabilityFormState>) => { setSaved(false); setFields(current => ({ ...current,...patch })) }
  return <form onSubmit={async e => {
    e.preventDefault()
    setSaved(false)
    const form = e.currentTarget
    if (await connection.dispatch({ type: 'setAvailability', availability: availability(new FormData(form)) })) {
      setFields(blankAvailability)
      setSaved(true)
      // Finishing an edit remounts this form, so the parent confirms the save instead.
      if (editing) done?.(true)
    }
  }}>
    {editing && <p className="meta">Editing <b>{editing.topic}</b> · {editing.meetingMode === 'online' ? 'Online' : 'On campus'} — saving updates this listing.
      Changing the topic or meeting mode adds a separate listing instead.</p>}
    <AvailabilityFields helper value={fields} change={update} helperValue={fields} helperChange={update} />
    <label>Your expertise (optional, shown to students)<input name="expertise" maxLength={280}
      placeholder="I finished OOP 1 with an A and can explain classes, inheritance and polymorphism."
      value={fields.expertise} onChange={e => update({ expertise: e.target.value })} /></label>
    <button className="action" disabled={!connection.writable}>{editing ? 'Update availability' : 'Save availability'}</button>
    {editing && done && <button className="secondary" type="button" onClick={() => done(false)}>Cancel editing</button>}
    {saved && <p role="status">Availability saved.</p>}
  </form>
}
