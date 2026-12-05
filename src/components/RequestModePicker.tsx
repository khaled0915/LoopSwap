import { HandHelping, Repeat2 } from 'lucide-react'

export type RequestMode = 'exchange' | 'quick-help'

const options = [
  { id: 'exchange', label: 'Skill Exchange', detail: 'Offer a skill and ask for one in return.', icon: Repeat2 },
  { id: 'quick-help', label: 'Quick Help', detail: 'Ask for or offer one-way help on a specific problem.', icon: HandHelping },
] as const

export function RequestModePicker({ mode, choose }: { mode: RequestMode; choose: (mode: RequestMode) => void }) {
  return <div className="request-modes" role="group" aria-label="Request mode">
    {options.map(({ id, label, detail, icon: Icon }) => <button key={id} type="button"
      aria-pressed={mode === id} aria-label={label} aria-describedby={'request-mode-' + id} onClick={() => choose(id)}>
      <Icon size={19} aria-hidden="true" />
      <strong>{label}</strong>
      <span id={'request-mode-' + id}>{detail}</span>
    </button>)}
  </div>
}
