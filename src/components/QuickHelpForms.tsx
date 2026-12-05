import { useState, type FormEvent } from 'react'
import type { QuickHelpAvailability, QuickHelpDraft } from '../lib/quickHelpContract'
import type { QuickHelpConnection } from '../lib/useQuickHelp'
import { fromDhakaInput } from '../lib/dhakaTime'
import { uuid } from '../lib/skillExchange'

const field = (data: FormData, name: string) => String(data.get(name) ?? '')

function availability(data: FormData): QuickHelpAvailability {
  return {
    topic: field(data,'topic'), courseCode: field(data,'courseCode') || null,
    meetingMode: data.get('meetingMode') === 'campus' ? 'campus' : 'online',
    availableFrom: fromDhakaInput(field(data,'from')), availableUntil: fromDhakaInput(field(data,'until')),
  }
}

function AvailabilityFields({ helper = false }: { helper?: boolean }) {
  return <>
    <div className="form-grid">
      <label>{helper ? 'Topic you can help with' : 'Topic or skill'}
        <input name="topic" required maxLength={48} placeholder="JavaScript" /></label>
      <label>Course (optional)<input name="courseCode" maxLength={24} placeholder="CSE101" /></label>
    </div>
    <label>Meeting mode<select name="meetingMode">
      <option value="online">Online</option><option value="campus">On campus</option>
    </select></label>
    <label>Available from (Dhaka time)<input name="from" type="datetime-local" required /></label>
    <label>Available until (Dhaka time)<input name="until" type="datetime-local" required /></label>
  </>
}

export function QuickHelpPost({ connection, posted }: { connection: QuickHelpConnection; posted: () => void }) {
  const [helpRequestId,setHelpRequestId] = useState(uuid)
  async function submit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault()
    const form = e.currentTarget
    const data = new FormData(form)
    const request: QuickHelpDraft = {
      ...availability(data), title: field(data,'title'), description: field(data,'description'),
      urgency: data.get('urgency') === 'urgent' ? 'urgent' : 'normal',
      durationMins: Number(data.get('duration')) as QuickHelpDraft['durationMins'],
    }
    if (await connection.dispatch({ type: 'createRequest', helpRequestId, request })) {
      form.reset()
      setHelpRequestId(uuid())
      posted()
    }
  }
  return <>
    <h1>Request Quick Help</h1>
    <p className="intro">Ask for help with one problem. Share the details with the helper you accept.</p>
    <form onSubmit={submit}>
      <label>Request title<input name="title" required maxLength={80} placeholder="My click handler isn’t firing" /></label>
      <label>What did you try?<textarea name="description" required rows={3} maxLength={1500} /></label>
      <div className="form-grid">
        <label>Duration<select name="duration" defaultValue="15">
          {[10,15,20].map(value => <option key={value} value={value}>{value} minutes</option>)}
        </select></label>
        <label>Urgency<select name="urgency"><option value="normal">Normal</option><option value="urgent">Urgent</option></select></label>
      </div>
      <AvailabilityFields />
      <button className="action" disabled={!connection.writable}>Post help request</button>
    </form>
  </>
}

export function QuickHelpAvailabilityForm({ connection }: { connection: QuickHelpConnection }) {
  const [saved,setSaved] = useState(false)
  return <form onSubmit={async e => {
    e.preventDefault()
    setSaved(false)
    const form = e.currentTarget
    if (await connection.dispatch({ type: 'setAvailability', availability: availability(new FormData(form)) })) {
      form.reset()
      setSaved(true)
    }
  }}>
    <AvailabilityFields helper />
    <button className="action" disabled={!connection.writable}>Save availability</button>
    {saved && <p role="status">Availability saved.</p>}
  </form>
}
